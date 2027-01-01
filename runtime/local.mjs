import {componentSession} from "./components.mjs";
import { hybridSession, applyInput } from "./hybrid.mjs";
import { visualSession } from "./visual.mjs";
import { appearance } from "../src/engine/commands/appearance.mjs";
import { commandSession } from "./commands.mjs";
import { layoutTools } from "./layout-tools.mjs";
import { mappingSession } from "./mapping.mjs";
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { recoverBeforeDiscovery } from "./recovery.mjs";
import { authorize, checkRoot } from "../src/engine/project/disk.ts";
import { createRegistry } from "../dist/project.cjs";
import { agentSession } from "./agent.mjs";
import { supervisor } from "./supervisor.mjs";
import { discoverySession } from "./discovery.mjs";

const secret = () => randomBytes(32).toString("hex");
const loopback = "127.0.0.1";
const minute = 60_000;

async function body(req) {
  if (req.headers["content-type"] !== "application/json") return;
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 524288) return;
    chunks.push(chunk);
  }
  try {
    const tuple = JSON.parse(Buffer.concat(chunks).toString());
    if (
      Array.isArray(tuple) &&
      (bytes <= 4096 || (tuple[0]==="components"&&bytes<=32768) || (tuple[0]==="agent_workspace" && bytes<=262144) || tuple[0] === "mapping" ||
        (tuple[0]==="inspection"&&bytes<=262144)) &&
      tuple.length >= 1 &&
      tuple.length <= 3 &&
      tuple.every((x) => typeof x === "string" || x === null)
    )
      return tuple;
  } catch {
    /* Reject malformed JSON at the boundary. */
  }
}

export async function startLocal(
  folder,
  {
    studio,
    connector,
    review,
    now = Date.now,
    registry = createRegistry(undefined, studio ? undefined : review?.dependencyRoot),
    writes = false,
    hybrid = false,
    transactionCheckpoint,
    nextServices,
    trace,
    state,
  } = {},
) {
  if (
    studio !== undefined &&
    (new URL(studio).protocol !== "https:" || new URL(studio).origin !== studio)
  )
    throw Error("Expected a trusted HTTPS origin without a path.");
  if (hybrid && writes) throw Error("Hybrid proposals require a read-only agent");
  const map = mappingSession(now);
  const components=componentSession(now);
  const visual = visualSession(now);
  const pinned = connector?.root ?? await authorize(folder);
  if (connector) await checkRoot(pinned);
  const html = studio ? undefined : await readFile(new URL("../dist/index.html", import.meta.url));
  let cursor = 0,
    project = null;

  const session = discoverySession({
    registry,
    pinned,
    chooseFolder: async () => {
      await checkRoot(pinned);
      recoverBeforeDiscovery(pinned.path, state);
      return pinned.path;
    },
    changed(id) {
      agent?.invalidate(true);
      cursor++;
      project = id;
    },
  });
  let pairing = secret(),
    token,
    deadline = now() + 5 * minute;
  let closing, timer, host, origin, healthCheck, pendingRead;
  const historyReads = new Set();
  let applyEnabled = false;
  const deliveries = new Map();
  let setup = !studio && review?.setup;
  let agent,
    commands,
    app,
    pending = false;
  function close() {
    if (!closing) {
      clearInterval(timer);
      pairing = undefined;
      closing = (async () => {
        try {
          // Keep only the already authenticated inspection exchange alive
          // until owned draft cleanup has received its acknowledgement.
          await review?.agents?.close();
          await commands?.close();
        } finally {
          token = undefined;
          agent?.changes.clearReview();
          agent?.reset();
          await app.close().finally(() => session.close()).finally(() => connector?.closed());
        }
      })();
    }
    return closing;
  }
  async function handle(req, res) {
    const h = req.headers;
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    function send(status, data) {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    }
    if (h.host !== host) return send(403);
    if (!studio && req.method === "GET" && req.url === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(html);
    }
    if (req.url !== "/rpc" || h.origin !== origin) return send(403);
    res.setHeader("Access-Control-Allow-Origin", origin);
    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Methods", "POST");
      res.setHeader(
        "Access-Control-Allow-Headers",
        "authorization, content-type, x-quil-version",
      );
      return send(204);
    }
    if (req.method !== "POST" || !["0.11", "0.12"].includes(h["x-quil-version"]))
      return send(400);
    const args = await body(req);
    if (!args) return send(400);
    if (connector && h["x-quil-version"] !== "0.12") return send(400);
    if (args[0]==="hybrid" && (!hybrid || h["x-quil-version"]!=="0.12" || args.length!==3 ||
      typeof args[1]!=="string" || typeof args[2]!=="string")) return send(400);
    if (args[0] === "command" && h["x-quil-version"] !== "0.12") return send(400);
    if (now() >= deadline && !closing) void close().catch(() => {
      console.error("Quil shutdown failed. Check the local session before reopening the project.");
    });
    if (closing && args[0] !== "inspection") return send(401);
    if (args[0] === "pair") {
      if (
        (connector ? args.length !== 2 || args[1] !== "connect-v1" : args.length !== 1) ||
        !pairing ||
        h.authorization !== "Bearer " + pairing
      )
        return send(401);
      token = secret();
      pairing = undefined;
      deadline = now() + 15 * minute;
      applyEnabled = hybrid && h["x-quil-version"] === "0.12";
      return send(200, {token, replyPoll:"inspection-v1", ...(!studio ? {...(setup ? {installMode:setup.mode}:{}),...(review?.agents ? {agentWorkspace:true}:{}),components:"components-v1",code:"session-v1",review:!!review,designBranch:review?.branch} : {}), ...(connector ? {connector: {protocol:"connect-v1", version:connector.version}} : {}), ...(applyEnabled ?
        {hybrid:"proposal-only-v1",hybridApply:"reviewed-apply-v1"} : {})});
    }
    if (!token || h.authorization !== "Bearer " + token) return send(401);
    if (args[0] === "install") {
      if (!setup || app.running || args.length !== 2 || args[1] !== setup.mode || h["x-quil-version"] !== "0.12" ||
          closing || session.selected() || pending) return send(403);
      pending = true;
      try {
        await setup.run();
        setup = undefined;
        return send(200,{ok:true,value:true});
      } catch {
        return send(200,{ok:false,error:{module:"project",code:"INTERNAL",
          message:"Dependency setup failed.",nextAction:"Check the Studio terminal and retry.",retryable:true}});
      } finally { pending = false; }
    }
    if (args[0] === "agent_workspace") {
      const owner = session.selected();
      const active = () => !studio && !closing && owner && session.selected() === owner &&
        app.snapshot(owner)?.session === args[1] && app.snapshot(owner)?.phase === "running" && app.snapshot(owner)?.owned && now() < deadline;
      if (!review?.agents || h["x-quil-version"] !== "0.12" || args.length !== 3 ||
          typeof args[2] !== "string" || !active()) return send(403);
      try {
        const query = JSON.parse(args[2]);
        const mutation = ["apply", "undo"].includes(query.action);
        if (mutation && pendingRead) await pendingRead.promise;
        if (mutation && pending) return send(409);
        if (mutation) pending = true;
        try {
          if (mutation && await commands.mutationBlocked()) return send(409);
          const result = await review.agents.request(query, {
            active, origin, session: args[1], cases: agent.cases(),
            record: agent.changes.recordMerge,
          });
          if (!active()) return send(409);
          return send(200, {ok:true, value:JSON.stringify(result)});
        } finally {
          if (mutation) pending = false;
        }
      } catch { return send(400); }
    }
    // Read-only polling cannot extend the pairing lifetime or grant hosted studios source access.
    if (args[0] === "code" || args[0] === "visual_review") {
      const owner = session.selected();
      const active = () => !studio && !closing && owner && session.selected() === owner &&
        app.snapshot(owner)?.session === args[1] && now() < deadline;
      if (args.length !== 3 || typeof args[1] !== "string" || typeof args[2] !== "string" ||
          h["x-quil-version"] !== "0.12" || !active()) return send(403);
      try {
        const changes = agent.changes;
        if(args[0]==="visual_review" && (!review || app.snapshot(owner)?.phase!=="running"))return send(403);
        const value = args[0]==="visual_review"
          ? await review(args[2],agent.cases(),id=>agent.authorizeCase(id))
          : await changes.reviewCode(args[2]);
        if (!active()) return send(409);
        return send(200, {ok:true, value});
      } catch { return send(409); }
    }
    if (!closing) deadline = now() + 15 * minute;
    if (
      args[0] === "mapping" &&
      args.length === 3 &&
      typeof args[2] === "string"
    ) {
      const project = session.selected();
      const valid = () => {
        const current = app.snapshot(project);
        return (
          !closing &&
          project === session.selected() &&
          current?.session === args[1] &&
          current.instrumented &&
          current.phase === "running"
        );
      };
      if (!valid()) return send(400);
      try {
        const value = await map(
          registry.lease(project),
          args[1],
          JSON.parse(args[2]),
          agent.cases(),
        );
        if (!valid()) return send(400);
        return send(200, { ok: true, value });
      } catch (e) {
        return send(200, {
          ok: false,
          error: e.fault ?? {
            module: "mapping",
            code: "INVALID_INPUT",
            message: "Could not verify this source.",
            nextAction: "Refresh and select again.",
            retryable: true,
          },
        });
      }
    }
    if (
      args[0] === "inspection" &&
      args.length === 3 &&
      typeof args[2] === "string"
    ) {
      try {
        const current = app.snapshot(session.selected());
        if (
          !current ||
          current.session !== args[1] ||
          !current.instrumented ||
          current.phase !== "running"
        )
          return send(400);
        const value = await agent.inspections.exchange(
          current.session,
          args[2],
        );
        if (!token) return send(401);
        return send(200, { ok: true, value });
      } catch (error) {
        // Acknowledge a known retired reply only at the transport boundary.
        if (token && error.retired && error.reason==="STALE_TARGET")
          return send(200,{ok:true,value:null});
        return send(400);
      }
    }
    if (args[0] === "changes" && args.length === 1)
      return send(200, {
        cursor,
        project,
        preview: app.running ? session.selected() : null,
      });
    // The controller owns serialization and duplicate identity. A status read
    // or duplicate completion must not disappear behind the generic RPC lock.
    if (args[0] === "command" && args.length === 3 && typeof args[1] === "string" && typeof args[2] === "string") {
      try {
        const input = JSON.parse(args[2]);
        const owner = session.selected();
        const control = ["status", "history", "cancel"].includes(input?.action);
        const current = () => {
          const view = app.snapshot(owner);
          return !closing && now() < deadline && session.selected() === owner &&
            view?.instrumented && view.session === args[1] && view.phase === "running";
        };
        const stale = () => { throw Object.assign(Error(), {reason:"STALE_TARGET"}); };
        const busy = () => { throw Object.assign(Error(), {reason:"BUSY"}); };
        if (!control && !current()) stale();
        // Background status/heartbeat/index reads share the generic RPC
        // lock. Let the first command wait for that read to finish rather
        // than reject an otherwise valid user gesture. Never wait behind a
        // writer, replay a command, or reuse an earlier runtime's authority.
        // The command coordinator still owns duplicate IDs and history proof.
        if (!control) {
          const until = performance.now() + 3000;
          while (pending && !commands.busy()) {
            const read = pendingRead, remaining = until - performance.now();
            if (!read || remaining <= 0) busy();
            let timeout;
            try {
              await Promise.race([
                read.promise,
                new Promise((_, reject) => {
                  timeout = setTimeout(() => reject(Object.assign(Error(), {reason:"BUSY"})), remaining);
                }),
              ]);
            } finally { clearTimeout(timeout); }
            if (!current()) stale();
          }
          if (!current()) stale();
        } else if (closing) stale();
        if (["undo","redo"].includes(input.action) && drafts?.hasDraft()) busy();
        if (["begin","commit"].includes(input.action)) drafts?.reset();
        const history = ["undo", "redo"].includes(input.action)
          ? Promise.withResolvers() : undefined;
        if (history) historyReads.add(history.promise);
        try {
          const value = await commands.request(args[1], input);
          agent.changes.verifyCode(value);
          return send(200, {ok:true,value});
        } finally {
          if (history) {
            historyReads.delete(history.promise);
            history.resolve();
          }
        }
      } catch (error) {
        return send(200, {ok:false,error:error.fault ?? {
          module:"commands",code:error.reason ?? "INVALID_INPUT",
          message:error.reason === "BUSY" ? "Another change is in progress." : "Could not confirm this live edit.",
          nextAction:"Check the command status before starting another edit.",retryable:true,
        }});
      }
    }
    if (args[0] === "select" && args[2] === null) args[2] = undefined;
    if (args[0] === "hybrid_apply") {
      if (!applyEnabled || h["x-quil-version"] !== "0.12" || args.length !== 3 ||
          typeof args[1] !== "string" || typeof args[2] !== "string") return send(400);
      const refuse = code => send(200, {ok:false,error:{
        module:"commands",code,retryable:code==="BUSY",
        message:code==="BUSY"?"Another operation is in progress.":"The reviewed change could not be applied.",
        nextAction:code==="RECOVERY_REQUIRED"?"Check the file and transaction status before continuing.":
          "Check the selected element and review a fresh diff.",
      }});
      let input;
      try { input=applyInput.parse(JSON.parse(args[2])); }
      catch { return refuse("INVALID_INPUT"); }
      const owner=session.selected(), runtime=args[1];
      const eligible=()=>owner && owner===session.selected() && validCommand(runtime,owner) &&
        app.snapshot(owner)?.owned && now()<deadline;
      if(!eligible())return refuse("STALE_TARGET");
      const previous=deliveries.get(input.draft);
      if(previous){
        if(previous.owner!==owner || previous.session!==runtime || previous.version!==input.version ||
           previous.digest!==input.digest)return refuse("ID_REUSED");
        await previous.done;
        if(previous.error)return refuse(previous.error);
        try { return send(200,{ok:true,value:await commands.request(runtime,{action:"status",command:input.draft})}); }
        catch {return refuse("STALE_TARGET");}
      }
      if(pendingRead)await pendingRead.promise;
      if(pending || deliveries.size>=4096)return refuse("BUSY");
      if(!eligible())return refuse("STALE_TARGET");
      const gate=Promise.withResolvers();
      pending=true;
      try {
        if(await commands.mutationBlocked())return refuse("BUSY");
        if(!eligible() || registry.lease(owner).catalog.framework!=="react-vite")
          return refuse("UNSUPPORTED");
        const delivery={owner,session:runtime,version:input.version,digest:input.digest,done:gate.promise};
        deliveries.set(input.draft,delivery);
        let result;
        try {
          result=await drafts.apply(runtime,input);
        } catch(error) {
          delivery.error=error.reason ?? error.fault?.code ?? "INVALID_INPUT";
          deliveries.delete(input.draft);
          return refuse(delivery.error);
        }
        if(result.state==="rejected"){
          delivery.error=result.reason;
          return refuse(result.reason);
        }
        const value=await commands.request(runtime,{action:"status",command:input.draft});
        agent.changes.verifyCode(value);
        return send(200,{ok:true,value});
      } catch(e) {
        if(deliveries.has(input.draft))return send(503);
        return refuse(e.reason ?? e.fault?.code ?? "INVALID_INPUT");
      } finally {pending=false;gate.resolve();}
    }
    if (args[0] === "hybrid") {
      // Revocation must be able to overtake an evidence read or queued reply.
      let input;
      try {
        input = JSON.parse(args[2]);
      } catch {
        return send(400);
      }
      if (input?.action === "discard") {
        try {
          return send(200, {
            ok: true,
            value: await drafts.studio(args[1], input),
          });
        } catch {
          return send(400);
        }
      }
      if (pending)
        return send(200, {
          ok: false,
          error: {
            module: "commands",
            code: "BUSY",
            message: "Studio busy.",
            nextAction: "Retry after the active request.",
            retryable: true,
          },
        });
      pending = true;
      try {
        if (await commands.mutationBlocked())
          throw Object.assign(Error(), { reason: "BUSY" });
        const value = await drafts.studio(args[1], input);
        return send(200, { ok: true, value });
      } catch (e) {
        const code = e.reason ?? e.fault?.code ?? "INVALID_INPUT";
        return send(200, {
          ok: false,
          error: {
            module: "commands",
            code,
            message: "Draft unavailable (" + code + ").",
            nextAction:
              code === "RESET_FAILED"
                ? "Stop the preview before editing again."
                : "Review the selection and check the draft again.",
            retryable: true,
          },
        });
      } finally {
        pending = false;
      }
    }
    // An unsolicited studio rescan retires the active lease even when the
    // source did not change. Defer only that read. Watcher invalidation and
    // disk rechecks still run, and inspection and cancellation stay available.
    if (args[0] === "rescan" && historyReads.size) {
      await Promise.all([...historyReads]);
      if (closing || now() >= deadline) return send(401);
      if (historyReads.size) return send(200, {ok:false, error:{
        module:"project", code:"BUSY", message:"History is still updating.",
        nextAction:"Refresh the project after the command finishes.",retryable:true,
      }});
    }
    if (pendingRead && ["components", "authorize_case", "authorize_artboard", "rescan"].includes(args[0])) {
      await pendingRead.promise;
      if (closing || now() >= deadline) return send(401);
    }
    if (healthCheck && ["stop", "components", "visual", "authorize_case", "authorize_artboard"].includes(args[0])) {
      await healthCheck.promise;
      if (closing || now() >= deadline) return send(401);
    }
    // A comparison board reads a permit for its private guest. Loading it
    // must never revoke a draft or authorize a change in the primary frame.
    const boardRead = args[0] === "authorize_artboard";
    if (boardRead && (h["x-quil-version"] !== "0.12" || args.length !== 3)) return send(400);
    if (["visual","authorize_case","stop"].includes(args[0])) drafts?.reset();
    const commandBlocked = ["components", "visual", "authorize_case", "authorize_artboard"].includes(args[0]) &&
      await commands.mutationBlocked();
    if (closing) return send(401);
    if (pending || commandBlocked)
      return send(200, {
        ok: false,
        error: {
          module: "runtime",
          code: "BUSY",
          message: "An operation is in progress.",
          nextAction: "Try again after it finishes.",
          retryable: true,
        },
      });
    // A bounded read-only external health probe must not randomly reject
    // agent reconnection or playback. Never queue behind an in-flight write.
    if (args[0] === "status") healthCheck = Promise.withResolvers();
    // These operations do not write authored files or change the selected
    // workspace/runtime. A rescan only refreshes the catalog; frame/evidence
    // reports update observational state. Everything else remains exclusive.
    const read = ["status", "rescan", "frame", "evidence"].includes(args[0])
      ? Promise.withResolvers() : undefined;
    pendingRead = read;
    const before = cursor;
    let result;
    pending = true;
    try {
      if(args[0]==="components"){
        const project=session.selected();
        const active=()=>!closing&&now()<deadline&&validCommand(args[1],project)&&app.snapshot(project)?.owned;
        if(studio||h["x-quil-version"]!=="0.12"||args.length!==3||!active())return send(403);
        try{
          const input=JSON.parse(args[2]);
          const value=await components(args[1],input,agent.changes,active,files=>app.sourceChanged(args[1],files));
          if(JSON.stringify(value).length>2000000)throw Object.assign(Error(),{reason:"PROJECT_LIMIT"});
          return send(200,{ok:true,value});
        }catch(e){
          return send(200,{ok:false,error:{module:"runtime",code:e.reason??e.fault?.code??"INVALID_INPUT",message:"Component request could not be completed.",nextAction:"Check the transaction status and refresh the source index.",retryable:false}});
        }
      }
      if (
        args.length === 3 &&
        args[0] === "visual" &&
        typeof args[2] === "string"
      ) {
        const project = session.selected();
        const current = app.snapshot(project);
        if (
          !current?.instrumented ||
          current.session !== args[1] ||
          current.phase !== "running"
        )
          return send(400);
        try {
          const lease = await agent.changes.refreshedLease();
          if (app.snapshot(project)?.session !== args[1]) return send(400);
          const input=JSON.parse(args[2]);
          if(appearance.isTyped(input?.property))throw Object.assign(Error("Use the managed typed command."),{reason:"UNSUPPORTED"});
          const value = await visual(
            lease,
            args[1],
            input,
            agent.cases(),
            agent.changes,
            async(instance,layout)=>{
              const valid=()=>{
                const active=app.snapshot(project);
                return !closing&&project===session.selected()&&active?.session===args[1]&&
                  active.instrumented&&active.phase==="running";
              };
              if(!valid())throw Object.assign(Error(),{reason:"STALE_TARGET"});
              const evidence=await agent.inspections.ask(args[1],"visual_preflight",instance,undefined,undefined,layout);
              if (evidence?.proof?.activation) {
                const activation = evidence.proof.activation;
                const record = await agent.authorizeCase(activation.id);
                if (!record?.kind || record.stale || record.id !== activation.id ||
                    record.version !== activation.version || record.route !== evidence.controls?.route)
                  throw Object.assign(Error(),{reason:"STALE_TARGET"});
              }
              if(!valid())throw Object.assign(Error(),{reason:"STALE_TARGET"});
              return evidence;
            },
          );
          result = { ok: true, value };
        } catch (e) {
          const code = e.reason ?? e.fault?.code ?? "INVALID_INPUT";
          result = {
            ok: false,
            error: e.fault ?? {
              module: "mapping",
              code,
              message:
                code === "BUSY"
                  ? "Another edit is using this file."
                  : code === "SAVED_RESPONSE_LOST"
                    ? "The change may have been saved. Check the preview before retrying."
                    : "Could not confirm this change. Check the project and select again.",
              nextAction: "Check the preview.",
              retryable: true,
            },
          };
        }
      } else if (
        args.length === 3 &&
        (args[0] === "authorize_case" || boardRead) &&
        typeof args[2] === "string"
      ) {
        const current = app.snapshot(session.selected());
        if (
          !current?.instrumented ||
          current.session !== args[1] ||
          current.phase !== "running"
        )
          return send(400);
        const item = await agent.authorizeCase(args[2]);
        result = { ok: true, value: item.version };
      } else if (
        args.length === 3 &&
        args[0] === "evidence" &&
        typeof args[2] === "string"
      ) {
        const current = await app.handle("recover", session.selected());
        if (current.session !== args[1] || !current.instrumented)
          return send(400);
        agent.answer(args[1], args[2]);
        result = { ok: true };
      } else if (
        args.length === 3 &&
        args[0] === "frame" &&
        ["live", "loading", "failed", "rebuilding", "unavailable"].includes(
          args[2],
        )
      ) {
        const current = await app.handle("recover", session.selected());
        if (current.session !== args[1] || !current.instrumented)
          return send(400);
        agent.report(args[1], args[2]);
        result = { ok: true };
      } else if (
        ["review", "launch", "attach", "recover", "status", "stop"].includes(
          args[0],
        )
      ) {
        const stopping=args[0]==="stop"?app.snapshot(session.selected()):undefined;
        if (args[0] === "stop") await commands.reset();
        result = { ok: true, value: await app.handle(...args) };
        // Only the supervisor's successful owned-process stop proves that
        // its temporary document/draft no longer exists. An external server
        // disconnect or a failed stop cannot retire this recovery gate.
        if(stopping?.owned&&stopping.session===args[1])commands.retireOwnedPreview(stopping.session);
      }
      else if (app.running && ["choose", "select", "close"].includes(args[0]))
        result = {
          ok: false,
          error: {
            module: "runtime",
            code: "BUSY",
            message: "An application is running.",
            nextAction: "Stop or disconnect it first.",
            retryable: true,
          },
        };
      else result = await session.handle(...args);
    } catch (e) {
      result = {
        ok: false,
        error: e?.fault ?? {
          module: "runtime",
          code: "INTERNAL",
          message: "Runtime request failed.",
          nextAction: "Rescan or restart Quil.",
          retryable: true,
        },
      };
    } finally {
      healthCheck?.resolve();
      healthCheck = undefined;
      pending = false;
      pendingRead = undefined;
      read?.resolve();
    }

    if (closing) return send(401);
    if (result.ok && args[0] === "stop") {
      await review?.agents?.reset();
      await commands.reset();
      agent.invalidate();
    }
    if (result.ok && args[0] === "status")
      result.value = {
        ...result.value,
        cases: result.value.instrumented ? agent.cases() : [],
        probe: agent.request(args[1]),
      };
    if (result.ok && ["close", "choose", "select"].includes(args[0])) {
      await commands.reset();
      agent.changes.clearReview();
      agent.reset();
    }
    if (result.ok && ["close", "choose"].includes(args[0])) project = null;
    if (result.ok && args[0] === "rescan" && cursor === before) project = null;
    send(200, result);
  }
  const server = createServer(
    { requestTimeout: 10000, headersTimeout: 5000 },
    (req, res) => {
      handle(req, res).catch(() => {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
    },
  );
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, loopback, resolve);
  });
  const { port } = server.address();
  host = loopback + ":" + port;
  origin = studio ?? "http://" + host;
  app = supervisor(registry, session.selected, origin, { now, trace, services:studio ? undefined : nextServices });
  const drafts = hybrid ? hybridSession({
    now, valid:runtime=>now()<deadline && validCommand(runtime,session.selected()),
    check:(...args)=>commands.hybridCheck(...args),
    sample:(...args)=>commands.hybridSample(...args),
    verifyReviewed:(...args)=>commands.verifyReviewed(...args),
    persistReviewed:(...args)=>commands.persistReviewed(...args),
  }) : undefined;
  agent = agentSession(registry, session.selected, app, origin, {
    hybrid:drafts,
    checkpoint:transactionCheckpoint,
    writes,
    state,
    now,
  });
  const validCommand = (runtime, project, cleanup = false) => {
    const current = app.snapshot(project);
    return (cleanup || !closing) && project === session.selected() &&
      current?.session === runtime && current.instrumented && current.phase === "running";
  };
  const query = async (runtime, tool, instance, layout, preview, check, history) => {
    const project = session.selected();
    const cleanup = preview?.action === "cancel";
    if (!validCommand(runtime, project, cleanup))
      throw Object.assign(Error(), {reason:"STALE_TARGET"});
    const value = await agent.inspections.askCommand(runtime, tool, instance, undefined, undefined, layout, preview, check, history);
    if (!validCommand(runtime, project, cleanup))
      throw Object.assign(Error(), {reason:"STALE_TARGET"});
    return value;
  };
  commands = commandSession({
    requireControls:true,
    changes:agent.changes,visual,now,cases:()=>agent.cases(),authorizeCase:id=>agent.authorizeCase(id),
    valid:validCommand,
    selection:runtime=>query(runtime,"get_selection"),
    capture:(runtime,instance,property)=>query(runtime,"command_capture",instance,property?{property}:undefined),
    restoreHistory:(runtime,history)=>query(runtime,"command_history_target",undefined,undefined,undefined,undefined,history),
    inspect:(runtime,instance,layout)=>query(runtime,"visual_preflight",instance,layout),
    preview:(runtime,payload)=>query(runtime,"command_preview",payload.instance,undefined,payload),
    verify:(runtime,check)=>query(runtime,"command_verify",undefined,undefined,undefined,check),
  });
  timer = setInterval(() => {
    if (now() >= deadline) void close().catch(() => {
      console.error("Quil shutdown failed. Check the local session before reopening the project.");
    });
  }, 5000);
  return {
    // Private host entry. Studio RPC separately requires a confirmed digest.
    ...(drafts ? { persistReviewed: drafts.persist } : {}),
    async agent(name, args = {}) {
      if (name==="disconnect") drafts?.pair(false);
      if (healthCheck) await healthCheck.promise;
      if (closing || now() >= deadline)
        throw Object.assign(Error(), { reason: "SESSION_ENDED" });
      const commandBlocked = ["connect", "disconnect", "begin_change", "submit_patch", "register_runtime", "activate_scenario", "reset_scenario"].includes(name) &&
        await commands.mutationBlocked();
      if (closing || now() >= deadline)
        throw Object.assign(Error(), { reason: "SESSION_ENDED" });
      if (commandBlocked)
        throw Object.assign(Error(), {reason:"BUSY"});
      if (
        Object.hasOwn(layoutTools, name) || [
          "explain_property",
          "get_edit_scopes",
          "get_impact",
          "get_selection",
          "inspect_element",
          "get_view_context",
          "highlight_element",
        ].includes(name)
      )
        return agent.call(name, args);
      if (pending) throw Object.assign(Error(), { reason: "BUSY" });
      pending = true;
      try {
        return await agent.call(name, args);
      } finally {
        pending = false;
      }
    },
    url: origin + "/#quil=" + port + "." + pairing + (connector ? "&connect=1" : ""),
    async stop() {
      try { await close(); }
      finally {
        const stopped = new Promise((resolve) => server.close(resolve));
        server.closeAllConnections();
        await stopped;
      }
      return {ok:true};
    },
  };
}

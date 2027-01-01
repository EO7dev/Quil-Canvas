import { runtimeFor, attachmentFor } from "./frameworks.mjs";
import { guardChild } from "./windows-job.mjs";
import { fork } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { hash } from "../src/engine/project/disk.ts";

function fault(
  code,
  message,
  nextAction = "Rescan the application and try again.",
) {
  throw Object.assign(Error(message), {
    fault: { module: "runtime", code, message, nextAction, retryable: true },
  });
}
const trust = () =>
  fault(
    "TRUST_REQUIRED",
    "Launch approval expired or the project changed.",
    "Review the current workspace and approve the script again.",
  );
const invalid = () =>
  fault(
    "INVALID_INPUT",
    "Invalid runtime request.",
    "Select the project and use its current controls.",
  );
function adapterFor(lease, lookup = runtimeFor) {
  const adapter = lookup(lease.catalog.framework);
  if (!adapter)
    fault(
      "UNSUPPORTED",
      "No live adapter for this application.",
      "Use project discovery or select a supported runtime.",
    );
  return adapter;
}
function local(origin) {
  if (!/^http:\/\/127\.0\.0\.1:[1-9]\d{3,4}$/.test(origin)) return false;
  const port = Number(origin.split(":").at(-1));
  return port >= 1024 && port <= 65535;
}
async function body(url) {
  const res = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(1800),
  });
  if (!res.ok || !res.body) throw Error();
  let size = 0;
  const parts = [];
  for await (const part of res.body) {
    if ((size += part.length) > 1048576) throw Error();
    parts.push(part);
  }
  return Buffer.concat(parts).toString();
}
async function terminate(child) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null)
    return;
  const group = process.platform !== "win32";
  const signal = (sig) => {
    try {
      if (group) process.kill(-child.pid, sig);
      else child.kill(sig);
    } catch (e) {
      if (e.code !== "ESRCH") throw e;
    }
  };
  if (child.exitCode === null && child.signalCode === null) {
    const exit = once(child, "exit");
    signal("SIGTERM");
    await Promise.race([exit, new Promise((r) => setTimeout(r, 3500).unref())]);
  }
  if (child.exitCode === null && child.signalCode === null) {
    signal("SIGKILL");
    await once(child, "exit");
  }
}

export function supervisor(
  registry,
  selected,
  studio,
  { port = 0, timeout, now = Date.now, services, trace } = {},
) {
  let review,
    active,
    busy = false,
    closed = false,
    last;
  function mark(stage, session, generation) {
    try { trace?.({stage,session,generation,at:performance.now()}); } catch {}
  }
  let retiring;
  function stop() {
    if(retiring)return retiring;
    retiring=retire().finally(()=>{retiring=undefined;});
    return retiring;
  }
  async function retire() {
    const a = active;
    if (!a) return;
    mark("stop",a.info.session);
    active = undefined;
    last = a.info.session;
    a.cancel?.();
    try {
      await terminate(a.child);
    } finally {
      await a.guard?.close();
      if (a.mirror) {
        await a.cleanup;
        await rm(a.mirror,{recursive:true,force:true,maxRetries:3});
      }
      mark("closed",a.info.session);
    }
  }
  const validateConfiguration = (a) => {
    if (a?.configuration && !a.configurationInvalid) {
      try { a.adapter.current(a.lease, a.configuration); }
      catch { a.configurationInvalid = true; a.info.phase = "failed"; }
    }
    return !a?.configurationInvalid;
  };
  const current = (id) => {
    if (!active || active.info.session !== id)
      fault(
        "STALE_TARGET",
        "This preview session has ended.",
        "Reopen the application.",
      );
    validateConfiguration(active);
    return active;
  };
  async function handle(...args) {
    const [action, id, value] = args;
    if (closed) invalid();
    if(action==="stop" && args.length===2 && retiring && id && last===id)return retiring;
    if (busy)
      fault(
        "BUSY",
        "Quil is still processing the previous request.",
        "Wait for the operation to finish.",
      );
    busy = true;
    try {
      if (action === "stop" && args.length === 2) {
        if (!active && id === last && id) return;
        current(id);
        await stop();
        return;
      }
      if (
        action === "recover" &&
        args.length === 2 &&
        id &&
        id === selected()
      ) {
        if (!active || active.info.project !== id)
          fault("STALE_TARGET", "No active preview for this project.");
        validateConfiguration(active);
        return active.info;
      }
      if (action === "status" && args.length === 2) {
        const a = current(id);
        if (!a.info.owned) {
          try {
            await body(a.info.origin + "/");
            if (
              a.info.bridge &&
              JSON.parse(await body(a.info.origin + a.adapter.identityPath))
                .instance !== a.info.bridge
            )
              throw Error();
            current(id);
            a.info.phase = "running";
          } catch {
            a.info.phase = "failed";
          }
        }
        return a.info;
      }
      if (
        args.length !== 3 ||
        !id ||
        id !== selected() ||
        typeof value !== "string" ||
        !value
      )
        invalid();
      if (active)
        fault(
          "BUSY",
          "An application is already open.",
          "Stop the current preview first.",
        );
      if (action === "review") {
        review = undefined;
        const lease = registry.lease(id), adapter = adapterFor(lease),
          command = adapter.inspect(lease, value, { fault, trust });
        let configuration;
        try { configuration = adapter.configuration?.(lease); } catch { trust(); }
        if (!lease.inputsCurrent()) trust();
        const grant = randomUUID(),
          c = lease.catalog;
        mark("review");
        review = { lease, script: value, grant, configuration, until: now() + 60000 };
        return {
          grant,
          ...(configuration ? {next:{
            compiler:adapter.plan(command).bundler,
            home:(configuration.options.basePath||"")+(configuration.options.trailingSlash||!configuration.options.basePath?"/":""),
            comparison:services?.database?"disabled":"isolated",
            packages:configuration.options.transpilePackages??[],
          }}:{}),
          script: value + " → " + command + (adapter.environment && / (?:--port|-p) /.test(command) ? " · isolated preview port" : "") + (adapter.environment && services?.label ? " · "+services.label : "") + (configuration?.hooks?.length ? " · runs "+configuration.hooks[0] : "") +
            (configuration?.tailwind==="v3" ? " · Tailwind 3 plugins" : "") +
            (configuration?.ephemeralAuthSecret ? " · temporary Auth.js secret" : ""),
          manager: c.packageManager,
          manifest: c.manifest,
          label: c.label,
        };
      }
      const info = {
        project: id,
        session: randomUUID(),
        origin: "",
        phase: "running",
        instrumented: action === "launch",
        owned: action === "launch",
      };
      if (action === "attach") {
        review = undefined;
        if (!local(value) || value === studio) invalid();
        const lease = registry.lease(id);
        const adapter = adapterFor(lease, attachmentFor);
        if (!(await adapter.matches(lease, value, body)))
          fault(
            "BRIDGE_UNAVAILABLE",
            "Could not match this server to the selected source.",
            "Use the app’s supported loopback origin, e.g. http://127.0.0.1:5173.",
          );
        if (closed || selected() !== id) invalid();
        let identity;
        try {
          if (adapter.identityPath)
            identity = JSON.parse(await body(value + adapter.identityPath));
        } catch {
          /* ordinary server */
        }
        if (identity?.instance) {
          if (
            identity.root !== hash(lease.root) ||
            identity.project !== id ||
            identity.studio !== studio ||
            typeof identity.instance !== "string" ||
            !/^[a-f0-9-]{36}$/.test(identity.instance)
          )
            fault(
              "BRIDGE_UNAVAILABLE",
              "The preview plugin belongs to a different workspace or studio.",
            );
          info.instrumented = true;
          info.bridge = identity.instance;
        }
        if (closed || selected() !== id || !lease.inputsCurrent()) invalid();
        info.origin = value;
        active = { info, adapter };
        return info;
      }
      if (action !== "launch") invalid();
      const ticket = review;
      review = undefined;
      if (
        !ticket ||
        ticket.grant !== value ||
        ticket.lease.catalog.id !== id ||
        now() >= ticket.until
      )
        trust();
      const { lease, script } = ticket;
      const adapter = adapterFor(lease);
      const plan = adapter.plan(
        adapter.inspect(lease, script, { fault, trust }),
      );
      const configuration = ticket.configuration;
      if (configuration) {
        try { adapter.current(lease, configuration); } catch { trust(); }
      }
      if(configuration?.options?.basePath || configuration?.options?.trailingSlash){
        info.basePath=configuration.options.basePath??"";
        info.trailingSlash=!!configuration.options.trailingSlash;
      }
      mark("launch",info.session);
      const child = fork(adapter.child, [], {
        cwd: lease.root,
        detached: process.platform !== "win32",
        stdio: ["ignore", "ignore", "ignore", "ipc"],
        execArgv: [],
        env: { ...(adapter.environment?.(configuration,services) ?? process.env), NODE_OPTIONS: "", NODE_ENV: "development" },
      });
      const a = (active = { info, child, adapter, lease, configuration });
      try {
        info.origin = await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error("TIMEOUT")), timeout ?? (plan.bundler ? 30000 : 15000));
          const fail = (reason) => {
            clearTimeout(timer);
            info.phase = "failed";
            reject(Error(reason));
          };
          a.cancel = () => fail("CANCELLED");
          child.once("error", () => fail("RUNTIME_MISSING"));
          child.once("exit", () => {
            if (process.platform !== "win32" && child.pid) {
              try {
                process.kill(-child.pid, "SIGKILL");
              } catch (e) {
                if (e.code !== "ESRCH")
                  process.emitWarning(
                    "Could not clean up a preview process group.",
                  );
              }
            }
            // Retain ownership in the supervisor even after a forced exit.
            // Never accept cleanup paths from an application process.
            if(a.mirror) a.cleanup=rm(a.mirror,{recursive:true,force:true,maxRetries:3})
              .catch(()=>mark("cleanup-retry",info.session));
            fail("PREVIEW_FAILED");
          });
          child.on("message", (m) => {
            if (m?.error)
              return fail(
                ["PORT_BUSY","NEXT_DEPENDENCIES_UNSUPPORTED","NEXT_CONFIG_CHANGED","NEXT_CONFIG_UNSUPPORTED","NEXT_BUILD_TIMEOUT","NEXT_BUILD_FAILED"].includes(m.error) && (m.error==="PORT_BUSY"||plan.bundler) ? m.error : "PREVIEW_FAILED",
              );
            if(active!==a)return;
            if (m?.stage==="generation" && Number.isSafeInteger(m.generation) && m.generation>0)
              mark(m.stage,info.session,m.generation);
            if (["mirror","first-response"].includes(m?.stage))mark(m.stage,info.session);
            if (m?.ready && local(m.ready)) {
              mark("compiler-ready",info.session);
              clearTimeout(timer);
              resolve(m.ready);
            }
          });
          const send = () => {
            if (
              closed ||
              active !== a ||
              !child.connected ||
              info.phase === "failed"
            )
              return fail("CANCELLED");
            if(plan.bundler)a.mirror=mkdtempSync(join(tmpdir(),"quil-next-"));
            child.send(
              {
                mirror:a.mirror,
                files: adapter.bridgeOptions(lease, studio).files,
                project: id,
                session: info.session,
                studio,
                port: plan.port ?? port,
                mode: plan.mode,
                bundler: plan.bundler,
                configuration,
                manifest: lease.catalog.manifest,
                workspaceRoot: lease.workspaceRoot,
              },
              (error) => {
                if (error) fail("PREVIEW_FAILED");
              },
            );
          };
          if (process.platform === "win32") {
            a.guard = guardChild(child);
            a.guard.ready.then(send).catch(() => fail("JOB_FAILED"));
          } else send();
        });
        if (closed || a !== active || info.phase !== "running")
          throw Error("CANCELLED");
        return info;
      } catch (e) {
        await stop();
        const nextFailure = plan.bundler && ({
          NEXT_DEPENDENCIES_UNSUPPORTED:"UNSUPPORTED",
          NEXT_CONFIG_CHANGED:"TRUST_REQUIRED",
          NEXT_CONFIG_UNSUPPORTED:"UNSUPPORTED",
          NEXT_BUILD_TIMEOUT:"TIMEOUT",
          NEXT_BUILD_FAILED:"PREVIEW_FAILED",
        })[e.message];
        const code = nextFailure || ([
          "PORT_BUSY",
          "TIMEOUT",
          "CANCELLED",
          "RUNTIME_MISSING",
        ].includes(e.message)
          ? e.message
          : "PREVIEW_FAILED");
        fault(
          code,
          code === "PORT_BUSY"
            ? "Preview port is occupied."
            : e.message === "NEXT_DEPENDENCIES_UNSUPPORTED"
              ? "Cannot create a bounded dependency mirror for Turbopack."
              : e.message === "NEXT_CONFIG_CHANGED"
                ? "Next configuration changed after approval. Review the project again."
                : e.message === "NEXT_CONFIG_UNSUPPORTED"
                  ? "This Next configuration or stylesheet uses unsupported compiler behavior."
                  : e.message === "JOB_FAILED"
              ? "Could not isolate Windows child processes. Launch cancelled."
              : "Preview did not start (" + code + ").",
          "Check the project's development config and dependencies, then retry.",
        );
      }
    } finally {
      busy = false;
    }
  }
  return {
    handle,
    // Private IPC only after the local writer has a durable receipt. Vite's
    // watcher can coalesce rapid rename/link cycles; request its normal
    // change path explicitly rather than guessing that a frame is current.
    async sourceChanged(session,files){
      const a=active;
      if(!a||a.info.session!==session||a.info.project!==selected()||!a.info.owned||!validateConfiguration(a))return false;
      if(a.lease?.catalog.framework!=="react-vite")return true; // Next owns its generation barrier.
      if(!a.child?.connected)return false;
      const request=randomUUID();
      return new Promise(resolve=>{
        const finish=ok=>{clearTimeout(timer);a.child.off("message",receive);a.child.off("exit",exited);resolve(ok&&active===a&&a.info.session===session);};
        const receive=message=>{if(message?.sourceSync===request)finish(message.ok===true)};
        const exited=()=>finish(false);
        const timer=setTimeout(()=>finish(false),3000);
        a.child.on("message",receive);a.child.once("exit",exited);
        a.child.send({type:"quil-source-sync",session,request,files},error=>{if(error)finish(false)});
      });
    },
    // Read-only access must not contend with a slow external health probe.
    snapshot(project) {
      if (
        !closed &&
        active?.info.origin &&
        active.info.project === project &&
        selected() === project
      ) {
        validateConfiguration(active);
        return { ...active.info };
      }
    },
    configurationCurrent(project) {
      return active?.info.project !== project || validateConfiguration(active);
    },
    get running() {
      return Boolean(active);
    },
    async close() {
      closed = true;
      review = undefined;
      await stop();
    },
  };
}

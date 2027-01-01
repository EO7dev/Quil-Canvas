import { randomUUID } from "node:crypto";
import { realpathSync, lstatSync } from "node:fs";
import { z } from "zod";
import { snapshot, digest, visualReview } from "./visual-review.mjs";
import {
  changes,
  clean,
  commit,
  ensure,
  parse,
  plan,
  route,
  state,
} from "./agent-files.mjs";
import { brief, detect, hints, invoke, preference } from "./agent-cli.mjs";
import { launch, verify } from "./agent-preview.mjs";
export { preference };
const spec = z.object({
  provider: z.enum(["codex", "claude", "opencode", "antigravity"]),
  kind: z.string().max(80),
  route,
  context: z.string().max(4000),
  count: z.number().int().min(1).max(3),
  parent: z.string().max(40),
  prompt: z.string().trim().min(1).max(8000),
});
export function withAgents(root, session, preferred, check, protectedPreview=false) {
  return Object.assign(visualReview(root, session), {
    agents: agentWorkspace(root, {
      preferred, protectedPreview,
      target: session?.name,
      check,
      tree: session?.tree,
    }),
  });
}
export function agentWorkspace(
  folder,
  { preferred, protectedPreview=false, target = "practice project", check = () => {}, tree } = {},
) {
  const root = realpathSync(folder),
    identity = lstatSync(root),
    drafts = new Map(),
    providers = detect(root);
  let discovered = [],
    undo,
    job,
    problem,
    handoff,
    approval,
    busy,
    epoch = 0,
    closed = false,
    owner;
  const guard = (ctx) => {
    const stat = lstatSync(root);
    ensure(
      ctx.active() &&
        !closed &&
        stat.isDirectory() &&
        stat.ino === identity.ino &&
        stat.dev === identity.dev &&
        realpathSync(root) === root,
      "Session changed",
    );
    check();
  };
  async function stop(d, retain) {
    const r = d.runtime;
    if (!r) return;
    await r.close();
    try {
      if (r.link && retain) {
        const files = snapshot(r.dir);
        changes(d.base, files);
        d.files = files;
        d.verified = d.checked = d.captures = undefined;
        d.failed = false;
      }
    } finally {
      clean(r.base);
      delete d.runtime;
    }
  }
  async function reset() {
    epoch++;
    job?.controller.abort();
    await job?.done;
    await busy;
    await Promise.all([...drafts.values()].map((d) => stop(d, false)));
    drafts.clear();
    discovered = [];
    undo = problem = handoff = approval = owner = undefined;
  }
  function add(raw, q, base, source) {
    if (q.kind === "Discover states") {
      let recipes;
      try {
        recipes = z
          .strictObject({ states: z.array(state).min(1).max(8) })
          .parse(JSON.parse(raw));
      } catch {
        throw Error("Expected JSON state recipes without file changes");
      }
      discovered = recipes.states.map(
        (s) =>
          "Suggested · " +
          s.label +
          " " +
          s.route +
          " " +
          JSON.stringify(s.steps) +
          " " +
          (s.expect ?? ""),
      );
      return;
    }
    const draft = parse(raw, source);
    changes(base, draft.files);
    const id = randomUUID();
    drafts.set(id, {
      ...draft,
      base,
      id,
      prompt: q.prompt,
      provider: q.provider,
    });
  }
  function status(list, cases) {
    return {
      providers: list,
      target,
      preferred: preferred ?? list.find((p) => p.installed)?.id ?? "codex",
      job: job && job.message + (Date.now() - job.activity > 20000
        ? " · Still waiting for the CLI. Check sign-in or cancel and retry." : ""),
      problem,
      signals: [...new Set([...discovered, ...hints(snapshot(root), cases)])],
      undo: undo?.token,
      drafts: [...drafts.values()].map((d) => ({
        id: d.id,
        name: d.name,
        provider: d.provider,
        route: d.route,
        states: d.states,
        prompt: d.prompt,
        files: [...changes(d.base, d.files).keys()],
        url: d.runtime?.url,
        link: d.runtime?.link,
        editing: !!d.runtime?.link,
        verified: d.verified,
        warnings: [
          ...(!d.states.length ? ["No state recipes supplied"] : []),
          ...(d.failed ? ["Resolve failed checks before merging"] : []),
        ],
      })),
    };
  }
  async function run(q, ctx, list) {
    const a = q.action;
    if (a === "status") return {};
    if (a === "cancel") {
      job?.controller.abort();
      await job?.done;
      return {};
    }
    ensure(!job, "Wait for generation or cancel");
    problem = undefined;
    if (["brief", "import", "generate"].includes(a)) {
      const result = spec.safeParse(q);
      ensure(result.success, "Provide a request, agent and local route");
      const params = result.data,
        parent = params.parent && drafts.get(params.parent);
      ensure(
        !params.parent || (parent && !parent.runtime?.link),
        "Unknown or active parent editor",
      );
      ensure(
        drafts.size + (a === "generate" ? params.count : 1) <= 6,
        "Discard a draft first (six maximum)",
      );
      const current = snapshot(root),
        base = parent?.base || current,
        source = parent?.files || base;
      const key = JSON.stringify([params, digest(current), digest(source)]);
      if (a === "import") {
        ensure(handoff === key, "Stale handoff. Prepare a new brief.");
        add(q.json, params, base, source);
        handoff = undefined;
        return {};
      }
      if (a === "brief") {
        handoff = key;
        return { brief: brief(root, source, params, ctx.cases, 1) };
      }
      ensure(
        list.find((p) => p.id === params.provider)?.installed,
        "CLI unavailable. Prepare an external handoff.",
      );
      let completed = 0;
      const task = (job = { activity: Date.now(), controller: new AbortController() });
      task.done = (async () => {
        try {
          for (let i = 1; i <= params.count; i++) {
            const label =
              "Generating variation " + i + " of " + params.count;
            task.activity = Date.now();
            task.message = label;
            const raw = await invoke(
              root,
              params.provider,
              source,
              brief(root, source, params, ctx.cases, i),
              task.controller.signal,
              () => { task.activity = Date.now(); },
            );
            task.controller.signal.throwIfAborted();
            guard(ctx);
            add(raw, params, base, source);
            completed++;
          }
        } catch (e) {
          problem = (completed ? completed + " of " + params.count + " completed and retained. " : "") +
            (task.controller.signal.aborted ? "Cancelled" : e.message + " Review the request and retry.");
        } finally {
          job = undefined;
        }
      })();
      return {};
    }
    if (a === "undo") {
      ensure(undo && q.token === undo.token, "No matching merge");
      commit(root, undo.after, undo.before, ctx.active);
      ctx.record?.(root, undo.after, undo.before, "undo");
      undo = approval = undefined;
      return {};
    }
    const d = drafts.get(q.id);
    ensure(d, "Unknown draft");
    if (a === "discard" || a === "stop") {
      ensure(a === "stop" || !d.runtime?.link, "Stop editor first");
      approval = undefined;
      await stop(d, a === "stop");
      if (a === "discard") drafts.delete(d.id);
      return {};
    }
    ensure(!d.runtime?.link, "Stop editor first");
    const p = plan(root, d);
    if (d.checked && d.checked !== digest(p.after)) {
      d.failed = true;
      d.verified = "Source changed. Run checks again.";
      d.captures = undefined;
    }
    if (a === "captures") return { captures: d.captures ?? [], draft: d.id };
    if (a === "review") {
      approval = p.review.token;
      return { plan: p.review };
    }
    ensure(
      q.token === approval && approval === p.review.token,
      "Stale approval. Review changes again.",
    );
    approval = undefined;
    const revision = digest(p.after);
    if (a === "apply") {
      ensure(!d.failed, "Resolve failed checks first");
      ensure(
        !d.runtime ||
          (d.runtime.revision === revision &&
            digest(snapshot(d.runtime.dir)) === revision),
        "Restart the stale preview first",
      );
      await stop(d, false);
      guard(ctx);
      commit(root, p.before, p.after, ctx.active);
      ctx.record?.(root, p.before, p.after, "edit");
      undo = { ...p, token: randomUUID() };
      drafts.delete(d.id);
      return {};
    }
    ensure(["preview", "verify", "edit"].includes(a), "Unknown action");
    ensure(!protectedPreview, "Agent previews require a separate isolated database seed.");
    if (d.runtime && (a === "edit" || d.runtime.revision !== revision))
      await stop(d, false);
    if (!d.runtime) {
      ensure(
        [...drafts.values()].filter((x) => x.runtime).length < 2,
        "Stop a preview first (two maximum)",
      );
      d.runtime = await launch(root, p.after, ctx.origin, a === "edit", tree);
      d.runtime.revision = revision;
      if (a === "edit") {
        d.base = p.before;
        d.files = p.after;
        return {};
      }
    }
    if (a === "verify") {
      d.failed = true;
      d.verified = "Check failed";
      d.captures = undefined;
      const verified = await verify(
        d.runtime.url,
        d,
        [390, 768, 1440].includes(q.width) ? q.width : 390,
      );
      d.verified = verified.report;
      d.captures = verified.captures;
      d.failed = false;
      d.checked = revision;
      return { captures: d.captures, draft: d.id };
    }
    return {};
  }
  return {
    preferred,
    reset,
    async close() {
      closed = true;
      await reset();
    },
    async request(q, ctx) {
      if (busy) return { error: "Workspace is busy" };
      const version = epoch;
      busy = (async () => {
        try {
          const list = await providers;
          guard(ctx);
          ensure(
            version === epoch && (!owner || owner === ctx.session),
            "Expired workspace",
          );
          owner = ctx.session;
          const extra = await run(q, ctx, list);
          ensure(version === epoch && ctx.active(), "Expired workspace");
          return { ...extra, status: status(list, ctx.cases) };
        } catch (e) {
          return { error: e.message };
        }
      })();
      try {
        return await busy;
      } finally {
        busy = undefined;
      }
    },
  };
}

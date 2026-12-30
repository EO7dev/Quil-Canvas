import { randomUUID } from "node:crypto";
import { Worker } from "node:worker_threads";

// Manual snapshots live in the journal. Agent snapshots stay private to this session.
export function changeRegistry(state) {
  const snapshots = new Map();
  let snapshotBytes = 0;
  const files = new Map(),
    edits = new Map();
  let worker,
    pending,
    epoch = 0,
    owner,
    failed = false;
  function close() {
    epoch++;
    files.clear();
    snapshots.clear();
    snapshotBytes = 0;
    edits.clear();
    owner = undefined;
    failed = false;
    pending?.reject(Error());
    pending = undefined;
    worker?.terminate();
    worker = undefined;
  }
  function saved(e, visual) {
    if (owner !== undefined && owner !== e.project) close();
    owner = e.project;
    if (edits.has(e.change)) return;
    const m = e.liveCommand,
      r = e.reviewed;
    let file = files.get(e.path);
    if (!file) {
      file = { id: randomUUID(), path: e.path, history: [], mixed: false };
      files.set(e.path, file);
    }
    const previous = file.history.at(-1);
    if (previous && previous.after !== e.before) file.mixed = true;
    const edit = {
      id: e.change,
      at: e.at,
      before: e.before,
      after: e.after,
      origin: r ? "Hybrid" : m || visual ? "Manual" : "Agent",
      intent: m?.intent ?? visual?.intent ?? e.intent ?? "edit",
      scope: m?.scope ?? visual?.scope,
      tag: m?.binding.tag ?? visual?.tag,
      route: (e.snapshot ?? r?.snapshot)?.controls?.route,
      scenario: m?.binding.scenario?.id,
      scenarioVersion: m?.binding.scenario?.version,
      property:
        m?.property ??
        r?.intents.find((i) => !i.protect)?.property ??
        visual?.property,
      initial: m?.valueBefore,
      value: m?.valueAfter,
      verified: false,
    };
    file.history.push(edit);
    edits.set(edit.id, edit);
  }
  function verify(value) {
    const item = edits.get(value?.receipt?.transaction);
    if (item && item.after === value.receipt.after?.revision)
      item.verified =
        value.state === "verified" && value.verification === "matched";
  }
  function run(job) {
    if (pending) throw Error("Busy");
    if (!worker) {
      const w = new Worker(new URL("./diff-worker.mjs", import.meta.url));
      worker = w;
      w.on("message", (msg) => {
        if (worker === w) pending?.resolve(msg);
      });
      const stop = () => {
        if (worker === w) {
          worker = undefined;
          pending?.reject(Error());
        }
      };
      w.on("error", stop);
      w.on("exit", stop);
      w.unref();
    }
    const gate = Promise.withResolvers();
    pending = gate;
    const timer = setTimeout(() => {
      if (pending === gate) {
        worker?.terminate();
        worker = undefined;
        gate.reject(Error());
      }
    }, 4000);
    worker.ref();
    try {
      worker.postMessage(job);
    } catch (e) {
      gate.reject(e);
    }
    return gate.promise.finally(() => {
      clearTimeout(timer);
      if (pending === gate) {
        pending = undefined;
        worker?.unref();
      }
    });
  }
  // Detail selection and background list refresh can overlap. The worker
  // accepts one job at a time, so serialize whole reviews, including lists.
  // Counts do not use the worker. Drop obsolete queued reads after close.
  let tail = Promise.resolve(), waiting = 0;
  async function review(lease, request) {
    if (request === "count") return read(lease, request);
    if (waiting >= 8) throw Error("Busy");
    const generation = epoch;
    waiting++;
    const result = tail.then(() => {
      if (epoch !== generation) throw Error("Expired review");
      return read(lease, request);
    });
    tail = result.then(() => {}, () => {});
    try { return await result; } finally { waiting--; }
  }
  async function read(lease, request) {
    const project = lease.projectId,
      version = epoch;
    if (failed || (owner !== undefined && owner !== project)) throw Error();
    const all = [...files.values()];
    const changed = (f) => f.history[0].before !== f.history.at(-1).after;
    if (request === "count") return { count: all.filter(changed).length };
    const list = request === "list";
    const [id, edit, extra] = request.split(":");
    const target = all.find((f) => f.id === id);
    if (!list && (!target || extra !== undefined || edit === "")) throw Error();
    async function compute(file, summary) {
      const last = file.history.at(-1);
      const selected = edit
        ? file.history.find((e) => e.id === edit)
        : undefined;
      if (edit && !selected) throw Error();
      const result = await run({
        root: lease.root,
        state,
        project,
        path: file.path,
        first: selected ?? file.history[0],
        last: selected ?? last,
        sources: [...new Set([(selected ?? file.history[0]).id, (selected ?? last).id])]
          .map(id => snapshots.get(id)).filter(Boolean),
        expected: last.after,
        summary,
      });
      if (!result || version !== epoch || last !== file.history.at(-1))
        throw Error();
      return { ...result, revision: last.after };
    }
    if (!list) return compute(target, false);
    const items = [];
    for (const file of all) {
      const result = await compute(file, true);
      const { added, removed, disk, limited } = result;
      items.push({
        ...file,
        changed: changed(file),
        added,
        removed,
        disk,
        limited,
      });
    }
    return { files: items };
  }
  return {
    close,
    verify,
    review,
    unavailable() { failed = true; },
    agent(entry, original, candidate) {
      saved(entry);
      snapshotBytes += Buffer.byteLength(original) + Buffer.byteLength(candidate);
      if (snapshotBytes > 32 * 1024 * 1024) {
        snapshots.set(entry.change, { ...entry, limited: true });
      } else snapshots.set(entry.change, { ...entry, original, candidate });
    },
    saved(e, visual) {
      try {
        saved(e, visual);
      } catch {
        failed = true;
      }
    },
  };
}

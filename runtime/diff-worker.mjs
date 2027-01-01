import { parentPort } from "node:worker_threads";
import { current, journal } from "./recovery.mjs";
import { compareText } from "./diff.mjs";
const cache = new Map(),
  summaries = new Map();
let size = 0;
function compare({ root, state, project, path, first, last, sources = [], summary }) {
  const key = [project, path, first.id, last.id, first.before, last.after].join(
    ":",
  );
  if (summary && summaries.has(key)) return summaries.get(key);
  if (cache.has(key)) return cache.get(key);
  let log;
  function load(item) {
    const e = sources.find(s => s.change === item.id) ?? (log ??= journal(root, state)).savedSource(item.id);
    if (
      e.project !== project ||
      e.path !== path ||
      e.before !== item.before ||
      e.after !== item.after
    )
      throw Error();
    return e;
  }
  const a = load(first),
    b = first.id === last.id ? a : load(last);
  const value = a.limited || b.limited ? {limited:true, rows:[]} : compareText(a.original, b.candidate);
  const { added, removed, limited } = value;
  if (summaries.size >= 4096) summaries.delete(summaries.keys().next().value);
  summaries.set(key, { value: { added, removed, limited } });
  const cost = JSON.stringify(value).length;
  while (cache.size && (size + cost > 4000000 || cache.size >= 64)) {
    const k = cache.keys().next().value;
    size -= cache.get(k).cost;
    cache.delete(k);
  }
  const result = { value, cost };
  cache.set(key, result);
  size += cost;
  return result;
}
parentPort.on("message", (job) => {
  try {
    let disk = "missing";
    try {
      disk =
        current(job.root, job.path).revision === job.expected
          ? "current"
          : "external";
    } catch {}
    const { value } = compare(job);
    parentPort.postMessage({
      disk,
      ...value,
      rows: job.summary ? [] : value.rows,
    });
  } catch {
    parentPort.postMessage(null);
  }
});

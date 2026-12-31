import { createHash, randomUUID } from "node:crypto";
import type { Site } from "../src/engine/runtime/instrument.ts";
import type { Plugin } from "vite";
type Transform = Extract<Plugin["transform"], (...args: never[]) => unknown>;
import { relative, sep } from "node:path";
import { developmentPlugin } from "../src/engine/runtime/instrument.ts";
import { openSources } from "../src/engine/project/sources.ts";

// A reproducible UUIDv8 binds the marker to its original opening tag.
// Use the host revision and AST location when verifying the guest marker.
export function marker(source: Site["source"], start: number) {
  const key = createHash("sha256")
    .update(JSON.stringify([source.file, source.revision, start]))
    .digest("hex");
  return [
    key.slice(0, 8),
    key.slice(8, 12),
    "8" + key.slice(13, 16),
    "a" + key.slice(17, 20),
    key.slice(20, 32),
  ].join("-") as Site["id"];
}

// Use a fresh snapshot for each hot replacement. These markers grant no edit permissions.
export async function mark(
  context: ThisParameterType<Transform>,
  root: string,
  id: string,
  code: string,
  options: Parameters<Transform>[2],
) {
  const name = relative(root, id).split(sep).join("/");
  if (
    !/\.[jt]sx?$/.test(name) ||
    name.split("/").some((x) => !x || x.startsWith(".") || x === "node_modules")
  )
    return;
  if (!code.includes("<") || name.endsWith(".ts")) return;
  const sources = openSources(root, [name]);
  try {
    const tool = developmentPlugin(
      sources,
      false,
      undefined,
      false,
      true,
      marker,
    );
    const transform = tool.plugin.transform;
    if (typeof transform === "function")
      return await transform.call(context, code, id, options);
  } finally {
    sources.close();
  }
}

// The host recomputes JSX locations from the leased bytes. The wire supplies
// only a module identity and the index of the marker in emitted source order.
export { resolveBinding } from "../src/engine/mapping/binding.ts";
export { rank } from "../src/engine/mapping/cascade.ts";
export { openSources };
type Span = Site["opening"];
type Index = {
  text: string;
  revision: string;
  sites: Site[];
  calls: Map<string, Span[]>;
  cost: number;
};
const indexes = new WeakMap<object, Map<string, Index>>();

export async function originalSites(
  project: ReturnType<typeof openSources>,
  name: string,
  ordinal: number,
  scope?: object,
) {
  const entry = [...project.byPath].find(([, s]) => s.file === name);
  if (!entry) return {};
  const [path, source] = entry;
  const cache = scope && (indexes.get(scope) ?? new Map<string, Index>());
  const prior = cache?.get(path);
  function select(index: Index) {
    const item = index.sites[ordinal];
    if (!item) return { site: undefined, callers: [] };
    // Never expose mutable cache entries or reuse a transform generation.
    const site = { ...structuredClone({ ...item, source: undefined }), source };
    site.trace.build.generation = randomUUID();
    return {
      site,
      callers: structuredClone(
        item.component ? (index.calls.get(item.component) ?? []) : [],
      ),
    };
  }
  if (
    cache &&
    prior &&
    prior.text === source.text &&
    prior.revision === source.revision
  ) {
    project.check();
    cache.delete(path);
    cache.set(path, prior);
    return select(prior);
  }
  const tool = developmentPlugin(
    project,
    false,
    undefined,
    false,
    true,
    marker,
    true,
  );
  const transform = tool.plugin.transform;
  if (typeof transform !== "function") return {};
  await transform.call(
    { environment: { name: "client" } } as ThisParameterType<Transform>,
    source.text,
    path,
    { ssr: false } as Parameters<Transform>[2],
  );
  const sites = [...tool.sites.values()].sort(
    (a, b) => a.opening.start - b.opening.start,
  );
  const site = sites[ordinal];
  // Styled adapters register package/environment checks on this project.
  // Do not cache those modules, even if a particular import went unused.
  if (
    !scope ||
    !cache ||
    source.text.length > 262144 ||
    tool.usesStyled ||
    sites.some((s) => s.style || s.trace.build.stages.length)
  ) {
    return {
      site,
      callers: site
        ? tool.invocationCandidates(site).map((c) => c.opening)
        : [],
    };
  }
  const calls = new Map<string, Span[]>();
  for (const c of tool.callsFor(name)) {
    if (c.target.file !== name) continue;
    const list = calls.get(c.target.name) ?? [];
    list.push(c.opening);
    calls.set(c.target.name, list);
  }
  const cost =
    source.text.length + sites.length * 256 + tool.callsFor(name).length * 64;
  const index = {
    text: source.text,
    revision: source.revision,
    sites,
    calls,
    cost,
  };
  if (cost <= 2_000_000) {
    cache.delete(path);
    cache.set(path, index);
    indexes.set(scope, cache);
    let total = 0;
    for (const item of cache.values()) total += item.cost;
    for (const [key, item] of cache) {
      if (cache.size <= 32 && total <= 2_000_000) break;
      cache.delete(key);
      total -= item.cost;
    }
  }
  return select(index);
}
export { rawSpan } from "../src/engine/mapping/cascade.ts";

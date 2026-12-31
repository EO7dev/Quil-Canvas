import { lstat, realpath } from "node:fs/promises";
import { join } from "node:path";
import { fileRoute } from "./frameworks.ts";
import { nextConfigStamp } from "./next-inputs.ts";
import type {
  Catalog,
  ComponentId,
  FileId,
  PageDefinition,
  Revision,
  Hint,
} from "../../../contracts/Quil-Engine-Contract";
import { type Candidate } from "./discovery.ts";
import { analyze, page, resolveImport, type FileFacts } from "./analysis.ts";
import { authored, hash, id, limit, source, stale, walk } from "./disk.ts";
export const buildFile =
  /^(?:index\.html|(?:tsconfig|jsconfig)(?:\.[\w-]+)?\.json|(?:vite|next|postcss|tailwind)\.config\.(?:[cm]?[jt]s|json))$/;
export type Entry = { id: FileId; revision: Revision; facts: FileFacts };
// These stamps accelerate catalog discovery only. Never use them to authorize
// a preview, mapping, file read, source mutation or history replay.
type Stamp = { key: string; length: number };
async function stamp(root: string, name: string) {
  const path = join(root, name);
  const st = await lstat(path, { bigint: true }).catch(() => stale(name));
  if (
    !st.isFile() ||
    st.nlink !== 1n ||
    !st.ino ||
    !st.ctimeNs ||
    !st.mtimeNs ||
    (await realpath(path).catch(() => stale(name))) !== path
  )
    return;
  return [
    st.dev,
    st.ino,
    st.size,
    st.mode,
    st.uid,
    st.gid,
    st.mtimeNs,
    st.ctimeNs,
  ].join(":");
}
export type Snapshot = {
  stamps: Map<string, Stamp>;
  byId: Map<FileId, string>;
  reread: number;
  reconciled: number;
  passes: number;
  catalog: Catalog;
  entries: Map<string, Entry>;
  reverse: Map<string, Set<string>>;
  changed: Set<string>;
  reach: Map<string, { pages: PageDefinition["id"][]; cost: number }>;
  pageKeys: Map<string, string>;
  reusedReach: number;
  parsed: number;
  inputs: Record<string, string>;
  nextStamp?: string;
};
export async function index(
  candidate: Candidate,
  previous: Snapshot | undefined,
  extra: PageDefinition[],
  check: () => void,
  refresh?: ReadonlySet<string> | null,
): Promise<Snapshot> {
  const { project, root } = candidate;
  const nextStamp =
    project.framework === "next"
      ? nextConfigStamp(root.path, candidate.dependencies.path)
      : undefined;
  const entries = new Map<string, Entry>(),
    reverse = new Map<string, Set<string>>(),
    changed = new Set<string>();
  const inputs: Record<string, string> = {};
  const stamps = new Map<string, Stamp>(),
    byId = new Map<FileId, string>();
  const now = performance.now();
  const reuse =
    previous &&
    refresh !== null &&
    previous.passes < 15 &&
    now - previous.reconciled < 60_000
      ? previous
      : undefined;
  const reconciled = reuse?.reconciled ?? now;
  const passes = reuse ? reuse.passes + 1 : 0;
  let parsed = 0,
    reread = 0,
    size = 0;
  const paths: string[] = [];
  // Reconcile directory membership even if a watcher dropped a rename.
  await walk(
    root,
    async (name) => {
      if (buildFile.test(name)) {
        inputs[name] = (await source(root, name)).revision;
      } else if (authored.test(name) && !/\.(generated|min|d)\./i.test(name)) {
        if (paths.length >= 10000) limit("source files");
        paths.push(name);
      }
    },
    check,
  );
  async function load(name: string) {
    check();
    const key = await stamp(root.path, name);
    const old = previous?.entries.get(name),
      cached = reuse?.stamps.get(name);
    if (old && key && cached?.key === key && !refresh?.has(name))
      return { name, entry: old, stamp: cached, length: cached.length };
    const input = await source(root, name);
    check();
    reread++;
    const length = input.text.length;
    const entry = old?.revision === input.revision ? old : undefined;
    return {
      name,
      entry,
      input,
      length,
      stamp: key ? { key, length } : undefined,
    };
  }
  // Limit outstanding file descriptors and preserve traversal order, including
  // record IDs, diagnostics and the aggregate source text bound.
  for (let i = 0; i < paths.length; i += 8) {
    const batch = await Promise.allSettled(paths.slice(i, i + 8).map(load));
    check();
    for (const result of batch) {
      if (result.status === "rejected") throw result.reason;
      const { name, entry, input, length, stamp: token } = result.value;
      size += length;
      if (size > 32 * 1024 * 1024) limit("source text");
      if (token) stamps.set(name, token);
      const file = entry?.id ?? previous?.entries.get(name)?.id ?? id<"file">();
      byId.set(file, name);
      if (entry) entries.set(name, entry);
      else {
        parsed++;
        changed.add(name);
        entries.set(name, {
          id: file,
          revision: input!.revision,
          facts: analyze(name, file, input!.text),
        });
      }
    }
  }
  for (const name of previous?.entries.keys() ?? [])
    if (!entries.has(name)) changed.add(name);
  const files = new Set(entries.keys()),
    technologies = new Set(project.technologies),
    unknown = new Set<string>();
  const pages: PageDefinition[] = [],
    states: Hint[] = [],
    animations: Hint[] = [];
  const pageFiles = new Map<string, PageDefinition[]>();
  const uses = new Map<string, FileId[]>();
  for (const [name, { facts, id: file }] of entries) {
    for (const item of facts.unknown) unknown.add(name + " · " + item);
    for (const spec of facts.imports) {
      if (!spec.startsWith(".")) {
        if (
          spec.startsWith("/") ||
          spec.startsWith("@/") ||
          spec.startsWith("#")
        )
          unknown.add(name + " · Unresolved alias");
        else if (/^(@[\w.-]+\/)?[\w.-]+(\/|$)/.test(spec)) {
          const dep = spec
            .split("/")
            .slice(0, spec.startsWith("@") ? 2 : 1)
            .join("/");
          technologies.add(dep);
          if (candidate.workspacePackages.has(dep))
            unknown.add(name + " · Shared workspace import " + dep);
        }
        continue;
      }
      const matches = resolveImport(name, spec, files);
      if (matches.length !== 1) {
        unknown.add(name + " · Unresolved local dependency");
        continue;
      }
      const users = reverse.get(matches[0]) ?? new Set<string>();
      users.add(name);
      reverse.set(matches[0], users);
    }
    for (const tag of facts.tags) {
      if (tag.from && !tag.from.startsWith(".")) continue;
      const targets = tag.from ? resolveImport(name, tag.from, files) : [name];
      if (targets.length !== 1) continue;
      const key = targets[0] + "#" + tag.name;
      if (tag.from && !entries.get(targets[0])?.facts.names.includes(tag.name))
        unknown.add(name + " · Indirect component import");
      const list = uses.get(key) ?? [];
      list.push(file);
      uses.set(key, list);
    }
    const fileHint = fileRoute(project.framework, name);
    for (const r of fileHint ? [...facts.routes, fileHint] : facts.routes) {
      const row = page(
        project.id,
        r.pattern,
        "static",
        file,
        r.offset,
        r.unresolved,
      );
      pages.push(row);
      const list = pageFiles.get(name) ?? [];
      list.push(row);
      pageFiles.set(name, list);
    }
    for (const hint of facts.states) states.push(hint);
    for (const hint of facts.animations) animations.push(hint);
    if (states.length + animations.length + pages.length > 50000)
      limit("catalog records");
  }
  const seen = new Map<string, PageDefinition>();
  for (const p of [...pages, ...extra]) {
    if (p.pattern === null || p.unresolved) unknown.add("Unresolved route");
    else if (seen.has(p.pattern)) unknown.add("Duplicate route " + p.pattern);
    else seen.set(p.pattern, p);
  }
  // Traverse backwards without recursion. A route may reach any component in
  // an imported module. This intentionally overestimates potential impact.
  let steps = 0;
  function parents(start: string) {
    const found = new Set([start]);
    for (const name of found) {
      if (++steps > 1000000) limit("dependency reachability");
      for (const user of reverse.get(name) ?? []) found.add(user);
    }
    return found;
  }
  for (const name of changed) {
    for (const user of previous?.reverse.get(name) ?? []) changed.add(user);
    for (const user of reverse.get(name) ?? []) changed.add(user);
  }
  // The exact ordered reverse edges and route ids determine component
  // reachability. Propagate differences down the graph, including cycles.
  const pageKeys = new Map<string, string>();
  const reach: Snapshot["reach"] = new Map();
  const dirty = new Set<string>();
  const imports = new Map<string, string[]>();
  let reusedReach = 0;
  for (const name of entries.keys()) {
    const key = JSON.stringify(pageFiles.get(name)?.map((p) => p.id) ?? []);
    pageKeys.set(name, key);
    const users = [...(reverse.get(name) ?? [])];
    if (
      !previous ||
      previous.pageKeys.get(name) !== key ||
      JSON.stringify(users) !==
        JSON.stringify([...(previous.reverse.get(name) ?? [])])
    )
      dirty.add(name);
    for (const user of users) {
      const deps = imports.get(user) ?? [];
      deps.push(name);
      imports.set(user, deps);
    }
  }
  for (const user of dirty)
    for (const dep of imports.get(user) ?? []) dirty.add(dep);
  const components: Catalog["components"][number][] = [];
  for (const [name, entry] of entries) {
    if (!entry.facts.names.length) continue;
    const cached = !dirty.has(name) && previous?.reach.get(name);
    const start = steps;
    let possible: PageDefinition["id"][];
    if (cached) {
      steps += cached.cost;
      if (steps > 1000000) limit("dependency reachability");
      possible = [...cached.pages];
      reusedReach++;
    } else {
      possible = [...parents(name)]
        .flatMap((k) => pageFiles.get(k) ?? [])
        .map((p) => p.id);
    }
    reach.set(name, { pages: [...possible], cost: steps - start });
    for (const [i, label] of entry.facts.names.entries()) {
      const consumers = uses.get(name + "#" + label) ?? [];
      if ((steps += consumers.length + possible.length) > 1000000)
        limit("component facts");
      components.push({
        name: label,
        file: entry.id,
        id: hash(entry.id + "#" + label + "#" + i) as ComponentId,
        consumers,
        pages: possible,
        coverage: unknown.size ? "unknown" : "partial",
      });
    }
  }
  const catalog: Catalog = {
    ...project,
    technologies: [...technologies].sort(),
    generation: (previous?.catalog.generation ?? 0) + 1,
    files: entries.size,
    pages: [...pages, ...extra],
    states,
    animations,
    components,
    unresolved: [...unknown],
  };
  if (
    nextStamp !== undefined &&
    nextConfigStamp(root.path, candidate.dependencies.path) !== nextStamp
  )
    stale("Next configuration");
  return {
    stamps,
    reach,
    pageKeys,
    reusedReach,
    byId,
    reread,
    reconciled,
    passes,
    catalog,
    entries,
    reverse,
    changed,
    parsed,
    inputs,
    nextStamp,
  };
}

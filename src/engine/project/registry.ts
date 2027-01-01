import {
  lstatSync,
  realpathSync,
  readFileSync,
  readdirSync,
  watch as observe,
  type FSWatcher,
} from "node:fs";
import { join, sep } from "node:path";
import type {
  ProjectPort,
  ProjectId,
  Manager,
  FileId,
  Version,
  Id,
  PageDefinition,
} from "../../../contracts/Quil-Engine-Contract";
import { attempt } from "../mapping/result.ts";
import {
  hash,
  authorize,
  checkRoot,
  fail,
  id,
  outside,
  safe,
  source,
  stale,
  type Root,
} from "./disk.ts";
import { discover, type Candidate } from "./discovery.ts";
import { index, buildFile, type Snapshot } from "./indexing.ts";
import { nextConfigStamp } from "./next-inputs.ts";
import { page, locationPattern } from "./analysis.ts";

type Notify = (change: Version | "rescan") => void;
type Session = {
  analysisScope: object;
  candidate: Candidate;
  selected: boolean;
  busy: boolean;
  closed: boolean;
  dirty: boolean;
  epoch: number;
  snapshot?: Snapshot;
  refresh?: Set<string> | null;
  manager?: Manager;
  manual: PageDefinition[];
  listeners: Set<Notify>;
  parentWatcher?: FSWatcher;
  watcher?: FSWatcher;
  writes: Set<Promise<unknown>>;
  dispose: Set<() => void | Promise<void>>;
};
const task = <T>(fn: () => T | Promise<T>) => attempt("project", fn);
function busy(): never {
  return fail(
    "BUSY",
    "Another project operation is active.",
    "Wait for it to finish and retry.",
  );
}
function requireSession(s: Session | undefined): Session {
  if (!s || s.closed) outside();
  return s;
}
function snapshot(s: Session) {
  requireSession(s);
  if (!s.snapshot || !s.selected)
    fail(
      "INVALID_INPUT",
      "Select an application first.",
      "Select a discovered workspace.",
    );
  if (s.dirty) stale("project index");
  return s.snapshot;
}
function notify(s: Session, event: Version | "rescan") {
  if (s.closed) return;
  for (const fn of s.listeners) {
    try {
      fn(event);
    } catch (e) {
      s.listeners.delete(fn);
      process.emitWarning(
        "Project subscription removed after listener failure",
      );
    }
  }
}
function invalidate(s: Session, reconcile = true) {
  if (reconcile) s.refresh = null;
  if (s.closed) return;
  s.epoch++;
  s.dirty = true;
  notify(s, "rescan");
}
function stop(s: Session) {
  const watcher = s.watcher;
  s.watcher = undefined;
  watcher?.close();
  s.parentWatcher?.close();
  s.parentWatcher = undefined;
}
const packageFile =
  /^(?:package(?:-lock)?\.json|npm-shrinkwrap\.json|pnpm-(?:workspace|lock)\.yaml|yarn\.lock)$/;
function start(s: Session, watch: typeof observe) {
  if (s.watcher || !s.listeners.size) return;
  const active = () => !s.closed && s.watcher === watcher;
  let watcher: FSWatcher;
  try {
    watcher = watch(
      s.candidate.root.path,
      { recursive: true, persistent: false },
      (event, path) => {
        if (!active()) return;
        const name = path?.split(sep).join("/");
        // Vite writes and renames optimizer files under node_modules/.vite
        // during cold launches. Those files are never part of the source index.
        if (name?.startsWith("node_modules/")) return;
        // Native Next dev may compile independently while Quil is open.
        // Its default .next tree is never authored or read by the mapper.
        // Ignore only that *root* output tree; hidden compiler configs still
        // retire the snapshot and are pinned independently by nextConfigStamp.
        if(s.candidate.project.framework==="next"&&name&&
          (name===".next"||name.startsWith(".next/"))) return;
        if (
          name &&
          !safe(name) &&
          !name.split("/").some((x) => x.startsWith(".") && x !== ".")
        )
          return;
        if (name && !safe(name) && event !== "rename") return;
        const entry = name && s.snapshot?.entries.get(name);
        if (!name || !entry || event === "rename") {
          if (name && entry) s.refresh?.add(name);
          invalidate(s, !name);
          return;
        }
        s.refresh?.add(name);
        const epoch = ++s.epoch;
        s.dirty = true;
        source(s.candidate.root, name).then(
          (input) => {
            if (active() && s.epoch === epoch)
              notify(s, { file: entry.id, revision: input.revision });
          },
          () => {
            if (active()) invalidate(s);
          },
        );
      },
    );
  } catch {
    return stale("file watcher");
  }
  s.watcher = watcher;
  function lost() {
    if (active()) {
      stop(s);
      invalidate(s);
    }
  }
  watcher.once("error", lost);
  watcher.once("close", lost);
  if (s.candidate.root.path !== s.candidate.folder.path) {
    try {
      const parent = watch(
        s.candidate.folder.path,
        { persistent: false },
        (_, name) => {
          if (active() && (!name || packageFile.test(name))) invalidate(s);
        },
      );
      s.parentWatcher = parent;
      parent.once("error", lost);
      parent.once("close", lost);
    } catch {
      stop(s);
      return stale("workspace watcher");
    }
  }
}

// One registry per trusted studio. Only a local host can mint a folder grant.
export function createRegistry(watch = observe, dependencyRoot?: string) {
  const grants = new Map<Id<"folder-grant">, Root>(),
    sessions = new Map<ProjectId, Session>();
  const get = (project: ProjectId) => requireSession(sessions.get(project));
  async function scan(s: Session, manager?: Manager) {
    if (s.busy || s.writes.size) busy();
    s.busy = true;
    s.dirty = true;
    const epoch = ++s.epoch;
    const check = () => {
      requireSession(s);
      if (s.epoch !== epoch) stale("changing workspace");
    };
    try {
      const old = s.candidate;
      await checkRoot(old.root);
      const candidates = await discover(old.folder, check, dependencyRoot);
      const latest = candidates.find((x) => x.relative === old.relative);
      check();
      if (
        !latest ||
        latest.key !== old.key ||
        latest.root.ino !== old.root.ino ||
        latest.root.dev !== old.root.dev
      )
        fail(
          "STALE_REVISION",
          "Workspace metadata changed.",
          "Reopen the folder and review application and manager choices.",
        );
      const project = latest.project;
      if (
        (manager !== undefined && !project.managers.includes(manager)) ||
        (project.managers.length > 1 && !manager)
      )
        fail(
          "INVALID_INPUT",
          "Package manager choice required.",
          "Choose one of the detected package managers.",
        );
      latest.project = {
        ...project,
        id: old.project.id,
        packageManager: manager ?? project.packageManager,
        warnings: project.warnings.filter(
          (w) => !manager || !w.startsWith("Conflicting"),
        ),
      };
      const next = await index(latest, s.snapshot, s.manual, check, s.refresh);
      check();
      start(s, watch);
      s.candidate = latest;
      s.snapshot = next;
      s.refresh = new Set();
      s.manager = manager;
      s.selected = true;
      s.dirty = false;
      return structuredClone(next.catalog);
    } finally {
      s.busy = false;
    }
  }
  async function close(project: ProjectId) {
    const s = get(project);
    s.closed = true;
    s.epoch++;
    stop(s);
    s.listeners.clear();
    const results = await Promise.allSettled([...s.writes]);
    const cleanup = await Promise.allSettled(
      [...s.dispose].map((fn) => Promise.resolve().then(fn)),
    );
    sessions.delete(project);
    if ([...results, ...cleanup].some((r) => r.status === "rejected"))
      fail(
        "RECOVERY_REQUIRED",
        "A pending operation failed during close.",
        "Check the transaction journal before reopening.",
      );
  }
  const port: ProjectPort = {
    discover: (grant) =>
      task(async () => {
        const folder = grants.get(grant);
        if (!folder) outside();
        const check = () => {
          if (grants.get(grant) !== folder) outside();
        };
        try {
          const candidates = await discover(folder, check, dependencyRoot);
          check();
          for (const candidate of candidates)
            sessions.set(candidate.project.id, {
              candidate,
              analysisScope: {},
              busy: false,
              selected: false,
              dirty: false,
              closed: false,
              epoch: 0,
              manual: [],
              listeners: new Set(),
              writes: new Set(),
              dispose: new Set(),
            });
          return candidates.map((c) => structuredClone(c.project));
        } finally {
          grants.delete(grant);
        }
      }),
    selectWorkspace: (project, manager) =>
      task(() => scan(get(project), manager)),
    describe: (project) =>
      task(() => structuredClone(snapshot(get(project)).catalog)),
    capabilities: (project) =>
      task(() => {
        const c = snapshot(get(project)).catalog;
        return {
          level: "detected" as const,
          technologies: [...c.technologies],
          blockers: [...c.warnings],
        };
      }),
    listComponents: (project) =>
      task(() => structuredClone(snapshot(get(project)).catalog.components)),
    listPages: (project) =>
      task(() => structuredClone(snapshot(get(project)).catalog.pages)),
    resolveFile: (project, name) =>
      task(() => {
        const entries = snapshot(get(project)).entries;
        const entry = entries.get(name);
        if (!safe(name) || !entry) outside();
        return entry.id;
      }),
    read: (project, file) =>
      task(async () => {
        const s = get(project);
        const item = [...(s.snapshot?.entries ?? [])].find(
          ([, e]) => e.id === file,
        );
        if (!item) outside();
        const [name, entry] = item;
        try {
          const input = await source(s.candidate.root, name);
          requireSession(s);
          if (input.revision !== entry.revision) invalidate(s);
          return { file, ...input };
        } catch (e) {
          invalidate(s);
          throw e;
        }
      }),
    watch: (project, fn) =>
      task(() => {
        const s = get(project);
        snapshot(s);
        if (typeof fn !== "function")
          fail("INVALID_INPUT", "Invalid subscription.");
        const listener: Notify = (value) => fn(value);
        s.listeners.add(listener);
        try {
          start(s, watch);
        } catch (e) {
          s.listeners.delete(listener);
          invalidate(s);
          throw e;
        }
        return () => {
          s.listeners.delete(listener);
          if (!s.listeners.size) stop(s);
        };
      }),
    registerRoute: (project, input, kind) =>
      task(() => {
        const s = get(project),
          current = snapshot(s);
        if (s.busy) busy();
        if (kind !== "manual" && kind !== "observed")
          fail("INVALID_INPUT", "Invalid discovery source.");
        const pattern = locationPattern(input);
        const existing = current.catalog.pages.find(
          (p) => p.pattern === pattern && p.discovery === kind,
        );
        if (existing) return structuredClone(existing);
        const row = page(project, pattern, kind, undefined, 0, true);
        s.manual.push(row);
        s.epoch++;
        current.catalog = {
          ...current.catalog,
          generation: current.catalog.generation + 1,
          pages: [...current.catalog.pages, row],
        };
        return structuredClone(row);
      }),
    rescan: (project) =>
      task(() => {
        const s = get(project);
        if (!s.selected) outside();
        return scan(s, s.manager);
      }),
    close: (project) => task(() => close(project)),
  };
  return {
    port,
    grant: (path: string, pinned?: Root) =>
      task(async () => {
        const root = await authorize(path),
          grant = id<"folder-grant">();
        if (
          pinned &&
          (root.path !== pinned.path ||
            root.dev !== pinned.dev ||
            root.ino !== pinned.ino)
        )
          outside();
        grants.set(grant, root);
        return grant;
      }),
    revoke: (grant: Id<"folder-grant">) => {
      grants.delete(grant);
    },
    async shutdown() {
      grants.clear();
      const results = await Promise.all([...sessions.keys()].map(port.close));
      return (
        results.find((r) => !r.ok) ?? { ok: true as const, value: undefined }
      );
    },
    diagnostics(project?: ProjectId) {
      const current = project ? sessions.get(project)?.snapshot : undefined;
      return {
        sessions: sessions.size,
        grants: grants.size,
        watchers: [...sessions.values()].reduce(
          (n, s) => n + Number(!!s.watcher) + Number(!!s.parentWatcher),
          0,
        ),
        parsed: current?.parsed,
        reread: current?.reread,
        changed: [...(current?.changed ?? [])],
      };
    },
    // Privileged coordination only. No source paths or callbacks cross IPC.
    trackWrite<T>(project: ProjectId, write: () => Promise<T>) {
      const s = get(project);
      snapshot(s);
      if (s.busy || s.writes.size) busy();
      const pending = Promise.resolve().then(write);
      s.writes.add(pending);
      return pending.finally(() => {
        s.writes.delete(pending);
        invalidate(s, false);
      });
    },
    // Code history reads remain scoped to the selected directory while
    // its mutable source index is invalidated by an external edit.
    reviewDirectory(project: ProjectId) {
      const session = get(project);
      if (!session.selected) outside();
      const root = session.candidate.root;
      const st = lstatSync(root.path);
      if (!st.isDirectory() || st.dev !== root.dev || st.ino !== root.ino ||
          realpathSync(root.path) !== root.path) outside();
      return root.path;
    },
    lease(project: ProjectId) {
      const s = get(project),
        current = snapshot(s),
        epoch = s.epoch;
      const valid = () => !s.closed && !s.dirty && s.epoch === epoch;
      const metadata = [
        ...s.candidate.metadata,
        { root: s.candidate.root, inputs: current.inputs },
      ];
      function inputsCurrent() {
        if (!valid()) return false;
        try {
          if (current.nextStamp !== undefined && nextConfigStamp(s.candidate.root.path, s.candidate.dependencies.path) !== current.nextStamp) return false;
          // Detect new config files and conflicting lockfiles even if their
          // creation event was dropped. Never evaluate a configuration.
          for (const { root, inputs } of s.candidate.metadata) {
            if (!valid()) return false;
            const dir = lstatSync(root.path);
            if (
              dir.ino !== root.ino ||
              dir.dev !== root.dev ||
              realpathSync(root.path) !== root.path
            )
              return false;
            for (const name of readdirSync(root.path)) {
              if (packageFile.test(name) && !Object.hasOwn(inputs, name))
                return false;
              if (
                root.path === s.candidate.root.path &&
                buildFile.test(name) &&
                !Object.hasOwn(current.inputs, name)
              )
                return false;
            }
          }
          return metadata.every(({ root, inputs }) => {
            const dir = lstatSync(root.path);
            if (
              dir.ino !== root.ino ||
              dir.dev !== root.dev ||
              realpathSync(root.path) !== root.path
            )
              return false;
            return Object.entries(inputs).every(([name, expected]) => {
              const path = join(root.path, name),
                st = lstatSync(path);
              return (
                st.isFile() &&
                st.nlink === 1 &&
                st.size <= 4194304 &&
                realpathSync(path) === path &&
                hash(readFileSync(path)) === expected
              );
            });
          });
        } catch {
          return false;
        }
      }
      // Pointer updates need the generation and a handful of IDs. Materialize
      // isolated public collections only if a caller actually requests them.
      let names: string[] | undefined;
      let catalog: Snapshot["catalog"] | undefined;
      return {
        root: s.candidate.root.path,
        workspaceRoot: s.candidate.dependencies.path,
        analysisScope: s.analysisScope,
        projectId: current.catalog.id,
        generation: current.catalog.generation,
        get authored() { return names ??= [...current.entries.keys()]; },
        get catalog() { return catalog ??= structuredClone(current.catalog); },
        valid,
        inputsCurrent,
        inputFingerprint:hash(JSON.stringify([current.nextStamp??null,[...new Set(metadata.map(({root,inputs})=>JSON.stringify([root.path,Object.entries(inputs).sort(([a],[b])=>a.localeCompare(b))])))].sort()])),
        allowsInput(name: string) {
          return (
            valid() &&
            (Object.hasOwn(current.inputs, name) ||
              current.entries.has(name) ||
              metadata.some(
                (m) =>
                  m.root.path === s.candidate.root.path &&
                  Object.hasOwn(m.inputs, name),
              ))
          );
        },
        async verifyFile(name: string) {
          const entry = current.entries.get(name);
          if (!entry || !valid()) stale("project lease");
          const input = await source(s.candidate.root, name);
          if (!valid() || input.revision !== entry.revision)
            stale("component definition");
        },
        pathFor(file: FileId) {
          if (!valid()) stale("project lease");
          return current.byId.get(file);
        },
        resolve(name: string) {
          if (!valid()) stale("project lease");
          const entry = current.entries.get(name);
          if (!entry) outside();
          return { file: entry.id, revision: entry.revision };
        },
        onClose(fn: () => void | Promise<void>) {
          requireSession(s);
          s.dispose.add(fn);
          return () => s.dispose.delete(fn);
        },
      };
    },
  };
}
export type Registry = ReturnType<typeof createRegistry>;

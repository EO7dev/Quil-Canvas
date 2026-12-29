import { detectFramework, frameworkWarning } from "./frameworks.ts";
import { lstat } from "node:fs/promises";
import { join, posix, sep } from "node:path";
import type {
  Manager,
  Project,
  WorkspaceId,
  ProjectId,
} from "../../../contracts/Quil-Engine-Contract";
import {
  type Root,
  authorize,
  checkRoot,
  entries,
  hash,
  id,
  invalid,
  source,
  walk,
  limit,
  outside,
} from "./disk.ts";

const managers: Record<string, Manager> = {
  "package-lock.json": "npm",
  "npm-shrinkwrap.json": "npm",
  "yarn.lock": "yarn",
  "pnpm-lock.yaml": "pnpm",
};
const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
function patterns(value: unknown, file: string): string[] {
  if (value === undefined) return [];
  if (
    !Array.isArray(value) ||
    value.some(
      (x) =>
        typeof x !== "string" ||
        !/^!?[\w@*/.-]+$/.test(x) ||
        x.includes("..") ||
        /^!?\//.test(x) ||
        x.length > 256,
    ) ||
    value.length > 256
  )
    invalid(file);
  return value.map((x) => x.replace(/^\.\//, "").replace(/\/$/, ""));
}
// Parse the common block and inline packages lists only. Do not execute YAML tags.
function pnpm(text: string) {
  const file = "pnpm-workspace.yaml",
    lines = text
      .split(/\r?\n/)
      .map((s) => s.replace(/\s*#.*/, "").trimEnd())
      .filter(Boolean);
  const start = lines.findIndex((s) => s.startsWith("packages:"));
  if (start < 0 || lines.filter((s) => s.startsWith("packages:")).length !== 1)
    invalid(file);
  const inline = lines[start].slice(9).trim();
  const list: string[] = [];
  if (inline) {
    if (!/^\[.*\]$/.test(inline)) invalid(file);
    if (inline !== "[]") list.push(...inline.slice(1, -1).split(","));
  } else
    for (const line of lines.slice(start + 1)) {
      if (!/^\s|^- /.test(line)) break;
      if (!/^\s*-\s+/.test(line)) invalid(file);
      list.push(line.trim().slice(1));
    }
  return patterns(
    list.map((s) => s.trim().replace(/^(['"])(.*)\1$/, "$2")),
    file,
  );
}
async function inspect(root: Root, label: string) {
  const names = new Set((await entries(root)).map((e) => e.name));
  const file = label === "." ? "package.json" : label + "/package.json";
  if (!names.has("package.json")) invalid(file);
  const manifest = await source(root, "package.json");
  let pkg: unknown;
  try {
    pkg = JSON.parse(manifest.text.replace(/^\uFEFF/, ""));
  } catch {
    invalid(file);
  }
  if (!record(pkg) || (pkg.name !== undefined && typeof pkg.name !== "string"))
    invalid(file);
  const groups = [
    pkg.dependencies,
    pkg.devDependencies,
    pkg.peerDependencies,
    pkg.scripts,
  ];
  for (const group of groups)
    if (
      group !== undefined &&
      (!record(group) ||
        Object.values(group).some((s) => typeof s !== "string"))
    )
      invalid(file);
  const deps = Object.keys(
    Object.assign(Object.create(null), ...groups.slice(0, 3)),
  );
  if (deps.length > 2000) limit("dependencies");
  if (deps.some((n) => !/^(?:@[\w.-]+\/)?[\w-][\w.-]*$/.test(n))) invalid(file);
  const inputs: Record<string, string> = { "package.json": manifest.revision };
  const choices = new Set<Manager>();
  for (const [name, manager] of Object.entries(managers))
    if (names.has(name)) {
      choices.add(manager);
      inputs[name] = (await source(root, name)).revision;
    }
  if (pkg.packageManager !== undefined) {
    if (typeof pkg.packageManager !== "string") invalid(file);
    const m = pkg.packageManager.split("@")[0];
    if (m === "npm" || m === "pnpm" || m === "yarn") choices.add(m);
    else invalid(file);
  }
  const workspaces = record(pkg.workspaces)
    ? pkg.workspaces.packages
    : pkg.workspaces;
  if (record(pkg.workspaces) && workspaces === undefined) invalid(file);
  const globs = patterns(workspaces, file);
  let yaml = "";
  if (names.has("pnpm-workspace.yaml")) {
    const input = await source(root, "pnpm-workspace.yaml");
    inputs["pnpm-workspace.yaml"] = yaml = input.revision;
    globs.push(...pnpm(input.text));
    choices.add("pnpm");
  }
  return {
    label,
    root,
    inputs,
    globs,
    choices,
    manifest: manifest.revision,
    yaml,
    deps,
    scripts: Object.keys(pkg.scripts ?? {}),
    name: typeof pkg.name === "string" ? pkg.name : label,
  };
}
export type Candidate = {
  project: Project;
  root: Root;
  folder: Root;
  dependencies: Root;
  key: string;
  relative: string;
  workspacePackages: Set<string>;
  metadata: { root: Root; inputs: Record<string, string> }[];
};
export async function discover(folder: Root, cancel: () => void, dependencyRoot?: string) {
  // Only the local session launcher can supply a containing worktree.
  // Keep discovery, indexing and edit authority rooted in the chosen app.
  const dependencies = dependencyRoot ? await authorize(dependencyRoot) : folder;
  if (folder.path !== dependencies.path && !folder.path.startsWith(dependencies.path + sep)) outside();
  const top = await inspect(folder, "."),
    all = [top];
  if (top.globs.length)
    await walk(
      folder,
      async (name) => {
        if (!name.endsWith("/package.json")) return;
        const dir = posix.dirname(name);
        const matches = (pattern: string) =>
          posix.matchesGlob(dir, pattern.replace(/^!/, ""));
        if (
          !top.globs.some((p) => !p.startsWith("!") && matches(p)) ||
          top.globs.some((p) => p.startsWith("!") && matches(p))
        )
          return;
        if (all.length >= 256) limit("workspaces");
        const path = join(folder.path, dir),
          root = await authorize(path);
        if (root.path !== path) outside();
        all.push(await inspect(root, dir));
      },
      cancel,
      true,
    );
  const parent = dependencies.path !== folder.path ? await inspect(dependencies, ".") : top;
  const result: Candidate[] = [];
  const workspacePackages = new Set(all.map((item) => item.name));
  for (const item of all) {
    cancel();
    const managers = [...new Set([...parent.choices, ...top.choices, ...item.choices])];
    const missing: string[] = [];
    const technologies = item.deps.sort();
    for (const dep of technologies) {
      cancel();
      if (all.some((p) => p.name === dep)) continue;
      let installed = false;
      for (const dir of new Set([item.root.path, folder.path, dependencies.path])) {
        try {
          if (
            (
              await lstat(join(dir, "node_modules", dep, "package.json"))
            ).isFile()
          )
            installed = true;
        } catch (e) {
          if ((e as NodeJS.ErrnoException).code !== "ENOENT")
            missing.push("Cannot check " + dep);
        }
      }
      if (!installed) missing.push(dep);
    }
    const framework = detectFramework(technologies);
    const warnings: string[] = [];
    const warning = frameworkWarning(framework);
    if (warning) warnings.push(warning);
    if (!managers.length) warnings.push("Package manager unknown.");
    if (managers.length > 1)
      warnings.push("Conflicting managers. Choose one explicitly.");
    if (!item.scripts.length) warnings.push("No package scripts.");
    if (missing.length) warnings.push("Missing or unverified dependencies.");
    const project: Project = {
      id: id<"project">(),
      workspace: hash(item.root.path) as WorkspaceId,
      label:
        item.label === "." ? item.name : item.name + " (" + item.label + ")",
      framework,
      managers,
      packageManager: managers.length === 1 ? managers[0] : "unknown",
      manifest: item.manifest,
      technologies,
      missing,
      warnings,
      scripts: item.scripts,
    };
    await checkRoot(item.root);
    result.push({
      project,
      root: item.root,
      folder,
      dependencies,
      relative: item.label,
      workspacePackages,
      metadata: [...new Set([parent, top, item])].map(({ root, inputs }) => ({
        root,
        inputs,
      })),
      key: hash(JSON.stringify([parent.inputs, top.inputs, item.inputs, managers])),
    });
  }
  return result;
}

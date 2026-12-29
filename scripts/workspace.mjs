// Only a design session can supply a larger dependency boundary. Never
// search arbitrary parents of a folder selected in direct or practice mode.
import { dirname, join, relative, resolve, sep, matchesGlob } from "node:path";
import {
  lstatSync,
  realpathSync,
  readFileSync,
  mkdirSync,
  writeFileSync,
  symlinkSync,
} from "node:fs";
import { parseExpression } from "@babel/parser";

function check(value, message = "Invalid workspace boundary") {
  if (!value) throw Error(message);
}
function regular(path) {
  const stat = lstatSync(path);
  check(
    stat.isFile() &&
      stat.nlink === 1 &&
      stat.size <= 524288 &&
      realpathSync(path) === path,
    "Unsafe or oversized workspace metadata",
  );
  return readFileSync(path);
}
export function dependencyRoot(root, tree = root) {
  if (tree === root) return root;
  check(
    root.startsWith(tree + sep) &&
      realpathSync(root) === root &&
      realpathSync(tree) === tree,
  );
  if (!lstatSync(join(tree, "package.json"), { throwIfNoEntry: false }))
    return root;
  const manifest = JSON.parse(
    regular(join(tree, "package.json"))
      .toString()
      .replace(/^\uFEFF/, ""),
  );
  const globs = manifest.workspaces?.packages ?? manifest.workspaces;
  const path = relative(tree, root).split(sep).join("/");
  if (Array.isArray(globs))
    check(
      globs.length <= 256 &&
        globs.every(
          (g) => typeof g === "string" && g.length <= 256 && !g.includes(".."),
        ),
      "Invalid workspace globs",
    );
  const matches = (g) =>
    matchesGlob(
      path,
      g
        .replace(/^!/, "")
        .replace(/^\.\//, "")
        .replace(/\/$/, "")
        .replace(/\/$/, ""),
    );
  return Array.isArray(globs) &&
    globs.some((g) => !g.startsWith("!") && matches(g)) &&
    !globs.some((g) => g.startsWith("!") && matches(g))
    ? tree
    : root;
}

// Preserve the real layout for relative extends. Only include referenced
// config files, never sibling app source, env files or the parent lockfile.
export function stageWorkspace(base, root, tree, files) {
  const parent = dependencyRoot(root, tree);
  const app = join(base, relative(parent, root));
  mkdirSync(app, { recursive: true });
  function put(path, data) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, data, { flag: "wx" });
  }
  for (const [path, data] of files) {
    check(resolve(app, path).startsWith(app + sep));
    put(join(app, path), data);
  }
  if (app !== base) {
    const pkg = JSON.parse(
      regular(join(parent, "package.json"))
        .toString()
        .replace(/^\uFEFF/, ""),
    );
    const manager =
      pkg.packageManager ||
      (["package-lock.json", "npm-shrinkwrap.json"].some((name) =>
        lstatSync(join(parent, name), { throwIfNoEntry: false })?.isFile(),
      )
        ? "npm"
        : undefined);
    put(
      join(base, "package.json"),
      JSON.stringify({ private: true, packageManager: manager }),
    );
  }
  const seen = new Set(),
    visiting = new Set();
  function config(file) {
    check(
      file.startsWith(parent + sep) &&
        /^tsconfig[\w.-]*\.json$/i.test(file.slice(file.lastIndexOf(sep) + 1)),
      "Unsupported TypeScript config outside workspace or invalid name",
    );
    if (seen.has(file)) return;
    check(
      !visiting.has(file) && visiting.size < 12 && seen.size < 64,
      "Invalid TypeScript config chain",
    );
    visiting.add(file);
    const data = file.startsWith(root + sep)
      ? files.get(relative(root, file).split(sep).join("/"))
      : regular(file);
    check(
      data && data.length <= 524288,
      "Missing or oversized TypeScript config",
    );
    if (!file.startsWith(root + sep))
      put(join(base, relative(parent, file)), data);
    const ast = parseExpression(data.toString());
    check(ast.type === "ObjectExpression", "Invalid TypeScript config");
    for (const entry of ast.properties) {
      if (entry.key?.value !== "extends" && entry.key?.name !== "extends")
        continue;
      for (const node of entry.value.type === "ArrayExpression"
        ? entry.value.elements
        : [entry.value]) {
        check(node?.type === "StringLiteral", "Invalid TypeScript extends");
        const value = node.value;
        check(
          !/^(?:[\\/]|[a-z]:)/i.test(value),
          "Absolute TypeScript config unsupported",
        );
        if (/^\.{1,2}[\\/]/.test(value))
          config(
            resolve(
              dirname(file),
              value.endsWith(".json") ? value : value + ".json",
            ),
          );
      }
    }
    visiting.delete(file);
    seen.add(file);
  }
  if (files.has("tsconfig.json")) config(join(root, "tsconfig.json"));
  let linked = false;
  for (const dir of new Set([root, parent])) {
    const modules = join(dir, "node_modules");
    if (!lstatSync(modules, { throwIfNoEntry: false })) continue;
    symlinkSync(
      realpathSync(modules),
      join(base, relative(parent, dir), "node_modules"),
      "junction",
    );
    linked = true;
  }
  check(linked, "Install workspace dependencies first");
  return app;
}

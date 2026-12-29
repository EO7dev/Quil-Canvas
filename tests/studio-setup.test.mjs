import { inspect } from "../connector/project.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  symlinkSync,
  rmSync,
  existsSync,
  mkdtempSync,
  realpathSync,
} from "node:fs";
import { stageWorkspace, dependencyRoot } from "../scripts/workspace.mjs";
import { installMode, install } from "../scripts/sessions.mjs";
import { createRegistry } from "../src/engine/project/registry.ts";

function workspace(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "quil-hoist-")));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const tree = join(dir, "tree"),
    root = join(tree, "apps", "ui"),
    dest = join(dir, "draft");
  mkdirSync(root, { recursive: true });
  const put = (path, text) => writeFileSync(join(tree, path), text);
  put(
    "package.json",
    JSON.stringify({ private: true, workspaces: ["apps/*"] }),
  );
  put("package-lock.json", "{}");
  put(
    "apps/ui/package.json",
    JSON.stringify({
      name: "ui",
      scripts: { dev: "vite" },
      dependencies: { react: "*", vite: "*", "react-dom": "*" },
    }),
  );
  put(
    "apps/ui/tsconfig.json",
    '{// policy\n"extends":"../../tsconfig.base.json",}',
  );
  put("tsconfig.base.json", '{"compilerOptions":{"strict":true}}');
  put(".env", "private");
  const files = new Map(
    ["package.json", "tsconfig.json"].map((p) => [
      p,
      readFileSync(join(root, p)),
    ]),
  );
  return { dir, tree, root, dest, put, files };
}
test("hoisted resolution keeps a single app grant and invalidates changed workspace metadata", async (t) => {
  const { tree, root, put } = workspace(t);
  symlinkSync(resolve("node_modules"), join(tree, "node_modules"), "junction");
  assert.match(
    (await inspect(root, tree)).report,
    /package manager npm; workspace node_modules present; dev script declared$/,
  );
  assert.match(
    (await inspect(root)).report,
    /package manager undetermined; local node_modules absent/,
  );
  await assert.rejects(inspect(tree, root), /Invalid dependency/);
  const registry = createRegistry(undefined, tree);
  t.after(() => registry.shutdown());
  const projects = await registry.port.discover(
    (await registry.grant(root)).value,
  );
  assert.equal(projects.value.length, 1);
  const [p] = projects.value;
  assert.deepEqual(p.managers, ["npm"]);
  assert.deepEqual(p.missing, []);
  assert.equal((await registry.port.selectWorkspace(p.id, "npm")).ok, true);
  const lease = registry.lease(p.id);
  assert.equal(lease.root, root);
  assert.equal(lease.workspaceRoot, tree);
  assert.equal(lease.inputsCurrent(), true);
  put("package-lock.json", '{"changed":true}');
  assert.equal(lease.inputsCurrent(), false);
  assert.equal((await registry.port.rescan(p.id)).ok, false);
});
test("draft copies only referenced configs, preserves split modules and never reads sibling source", (t) => {
  const { tree, root, dest, put, files } = workspace(t);
  mkdirSync(join(tree, "node_modules"));
  mkdirSync(join(root, "node_modules"));
  put("tsconfig.extra.json", "{}");
  put("tsconfig.base.json", '{"extends":["./tsconfig.extra"]}');
  put("apps/private.ts", "private");
  const app = stageWorkspace(dest, root, tree, files);
  assert.equal(
    realpathSync(join(app, "node_modules")),
    join(root, "node_modules"),
  );
  assert.equal(
    realpathSync(join(dest, "node_modules")),
    join(tree, "node_modules"),
  );
  assert.equal(readFileSync(join(dest, "tsconfig.extra.json"), "utf8"), "{}");
  for (const p of [".env", "apps/private.ts", "package-lock.json"])
    assert(!existsSync(join(dest, p)));
});
for (const [label, value] of [
  ["escape", "../../../tsconfig.secret.json"],
  ["missing", "../../tsconfig.missing.json"],
  ["cycle", "./tsconfig.json"],
  ["absolute", "/tsconfig.json"],
  ["nonconfig", "../../package.json"],
])
  test("reject " + label + " in staged extends", (t) => {
    const { tree, root, dest, files } = workspace(t);
    mkdirSync(join(tree, "node_modules"));
    files.set("tsconfig.json", Buffer.from(JSON.stringify({ extends: value })));
    assert.throws(
      () => stageWorkspace(dest, root, tree, files),
      /config|ENOENT/,
    );
  });
test("reject linked config, undeclared or excluded workspaces and missing dependencies", (t) => {
  const { tree, root, dest, put, files } = workspace(t);
  assert.throws(() => stageWorkspace(dest, root, tree, files), /dependencies/);
  rmSync(dest, { recursive: true });
  rmSync(join(tree, "tsconfig.base.json"));
  symlinkSync(join(tree, ".env"), join(tree, "tsconfig.base.json"));
  assert.throws(() => stageWorkspace(dest, root, tree, files), /Unsafe/);
  put("package.json", '{"workspaces":["apps/*","!apps/ui"]}');
  assert.equal(dependencyRoot(root, tree), root);
  assert.equal(dependencyRoot(root), root);
  assert.throws(() => dependencyRoot(root, dest));
});
test("refuse manager changes, ambiguous locks, and linked installation targets", async (t) => {
  const { tree, put } = workspace(t);
  assert.equal(installMode(tree), "ci");
  rmSync(join(tree, "package-lock.json"));
  assert.equal(installMode(tree), "install");
  await assert.rejects(install(tree, "ci"), /manager/);
  put("yarn.lock", "");
  assert.equal(installMode(tree), undefined);
  rmSync(join(tree, "yarn.lock"));
  symlinkSync(resolve("node_modules"), join(tree, "node_modules"), "junction");
  assert.throws(() => installMode(tree), /Linked/);
});

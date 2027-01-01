import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  readdir,
  symlink,
  link,
  rm,
  rename,
  chmod,
} from "node:fs/promises";
import { join, dirname, resolve } from "node:path";
import { EventEmitter } from "node:events";
import { createRegistry } from "../src/engine/project/registry.ts";
import { buildProfile } from "../src/engine/project/profile.ts";
import { createMapper } from "../src/engine/mapping/index.ts";
import { componentResolver } from "../desktop/component.mjs";
const ok = (r) => {
  assert.equal(r.ok, true, JSON.stringify(r.error));
  return r.value;
};
const fault = (r, code) => {
  assert.equal(r.ok, false);
  assert.equal(r.error.code, code, r.error.message);
  assert.ok(r.error.nextAction);
  assert.equal("value" in r, false);
  return r.error;
};
const app = JSON.stringify({
  name: "app",
  dependencies: { react: "19", vite: "8", "framer-motion": "*" },
  scripts: { dev: "node malicious.js", postinstall: "node malicious.js" },
});
const mono = {
  "package.json": JSON.stringify({ workspaces: ["apps/*", "packages/*"] }),
  "package-lock.json": "{}",
  "apps/dashboard/package.json": app,
  "apps/service/package.json": '{"name":"api","dependencies":{"express":"*"}}',
  "packages/common/package.json": '{"name":"ui"}',
  "apps/dashboard/src/App.tsx":
    'import {Route} from "react-router-dom";export function App(){return <Route path="dashboard"/>}',
  "apps/dashboard/vite.config.ts": 'throw Error("must never run")',
};
async function prepare(t, files = {}, watch) {
  const root = await mkdtemp(resolve(".test-project-"));
  const registry = createRegistry(watch),
    p = registry.port;
  t.after(async () => {
    ok(await registry.shutdown());
    await rm(root, { recursive: true, force: true });
  });
  const put = async (name, value) => {
    const path = join(root, name);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, value);
    return path;
  };
  for (const [file, data] of Object.entries(files)) await put(file, data);
  const discover = async () => p.discover(ok(await registry.grant(root)));
  const select = async () => {
    const [first] = ok(await discover());
    return ok(await p.selectWorkspace(first.id));
  };
  return { root, registry, p, put, discover, select };
}
async function snapshot(dir) {
  const entries = [];
  for (const name of (
    await readdir(dir, { recursive: true, withFileTypes: true })
  ).sort((a, b) => a.name.localeCompare(b.name))) {
    const path = join(name.parentPath, name.name);
    entries.push([path, name.isFile() ? await readFile(path, "hex") : null]);
  }
  return entries.sort((a, b) => a[0].localeCompare(b[0]));
}
const resources = () =>
  process
    .getActiveResourcesInfo()
    .filter((s) => /PROCESSWRAP|FSEVENTWRAP|FSWatcher|ProcessWrap/i.test(s))
    .length;
test("M01.2–5 monorepo discovery, explicit selection and stable identity leave files and processes unchanged", async (t) => {
  const f = await prepare(t, {
    ...mono,
    "apps/dashboard/malicious.js": 'require("fs").writeFileSync("touched","!")',
    "apps/dashboard/yarn.lock": "",
  });
  const before = await snapshot(f.root),
    count = resources();
  for (let i = 0; i < 4; i++) {
    const items = ok(await f.discover());
    assert.equal(items.length, 4);
    const dash = items.find((p) => p.framework === "react-vite");
    assert.deepEqual(dash.managers, ["npm", "yarn"]);
    assert.deepEqual(dash.scripts, ["dev", "postinstall"]);
    assert.ok(dash.missing.includes("react"));
    assert.ok(items.find((p) => p.label.includes("service")).warnings.length);
    fault(await f.p.selectWorkspace(dash.id), "INVALID_INPUT");
    const c = ok(await f.p.selectWorkspace(dash.id, "npm"));
    assert.equal(c.packageManager, "npm");
    assert.equal(c.pages[0].pattern, "/dashboard");
    assert.equal(ok(await f.p.capabilities(c.id)).level, "detected");
    const off = ok(await f.p.watch(c.id, () => {}));
    assert.equal(f.registry.diagnostics().watchers, 2);
    off();
    for (const p of items) ok(await f.p.close(p.id));
    assert.equal(f.registry.diagnostics().sessions, 0);
    assert.equal(f.registry.diagnostics().watchers, 0);
  }
  await new Promise((r) => setImmediate(r));
  assert.equal(resources(), count);
  assert.deepEqual(await snapshot(f.root), before);
});
test("M01.4 pnpm exclusion, malformed and missing manifests do not fall back", async (t) => {
  const f = await prepare(t);
  fault(await f.discover(), "PROJECT_INVALID");
  await f.put("package.json", "{");
  fault(await f.discover(), "PROJECT_INVALID");
  await f.put("package.json", "{}");
  await f.put(
    "pnpm-workspace.yaml",
    "packages:\n - 'apps/*'\n - '!apps/exclude'",
  );
  await f.put("apps/exclude/package.json", "{");
  await f.put("apps/a/package.json", "{");
  assert.match(fault(await f.discover(), "PROJECT_INVALID").message, /apps\/a/);
  await f.put("apps/a/package.json", app);
  const result = ok(await f.discover());
  assert.equal(result.length, 2);
  assert.equal(result[1].packageManager, "pnpm");
  await f.put("pnpm-workspace.yaml", "packages: [../outside]");
  fault(await f.discover(), "PROJECT_INVALID");
});
test("M01.2–3 one-use grants, opaque IDs, traversal, sibling, symlink, hard link, directory and stale handles", async (t) => {
  const f = await prepare(t, {
    "package.json": app,
    "a/Button.tsx": "\uFEFFexport const Button=()=>null\r\n",
    "b/Button.tsx": "// hello",
  });
  const grant = ok(await f.registry.grant(f.root));
  f.registry.revoke(grant);
  fault(await f.p.discover(grant), "OUTSIDE_ROOT");
  const c = await f.select(),
    a = ok(await f.p.resolveFile(c.id, "a/Button.tsx")),
    b = ok(await f.p.resolveFile(c.id, "b/Button.tsx"));
  assert.notEqual(a, b);
  const src = ok(await f.p.read(c.id, a));
  assert.equal(src.encoding, "utf8-bom");
  assert.equal(src.newline, "crlf");
  assert.equal(src.text.charCodeAt(0), 65279);
  for (const bad of [
    "../Button.tsx",
    "/etc/passwd",
    "..\\outside",
    "a/../b/Button.tsx",
    "node_modules/a.js",
    "a",
  ])
    fault(await f.p.resolveFile(c.id, bad), "OUTSIDE_ROOT");
  const other = await f.select();
  assert.equal(other.workspace, c.workspace);
  assert.notEqual(other.id, c.id);
  fault(await f.p.read(other.id, a), "OUTSIDE_ROOT");
  ok(await f.p.close(other.id));
  fault(await f.p.describe(other.id), "OUTSIDE_ROOT");
  const path = join(f.root, "a/Button.tsx");
  for (const replace of [
    (p) => symlink(resolve("package.json"), p),
    (p) => link(join(f.root, "b/Button.tsx"), p),
    (p) => mkdir(p),
  ]) {
    await rm(path, { force: true });
    await replace(path);
    fault(await f.p.read(c.id, a), "OUTSIDE_ROOT");
  }
  ok(await f.p.close(c.id));
  fault(await f.p.read(c.id, a), "OUTSIDE_ROOT");
});
test("M01.6–8,11 incremental graph, cycles, route templates, conditional and motion evidence", async (t) => {
  const code = `import {Route as R,createBrowserRouter} from "react-router-dom"
 import {Button as Action} from "./Button"
 export function App(){return <R path="customers"><R index/><R path=":id?" element={<Action variant="x"/>}/><R path={value}/><R path="*"/></R>}
 const router=createBrowserRouter([{path:"/settings",children:[{path:"billing",lazy:()=>import("./Button")}]},{path:"/customers"}])`;
  const f = await prepare(t, {
    "package.json": app,
    "App.tsx": code,
    "Button.tsx":
      'import "./App";export function Button(){return busy?<span/>:<button disabled/>}',
    "a.css": "button:hover{transition:all 1s} @keyframes a{to{opacity:0}}",
    "broken.tsx": "<",
    "A.stories.tsx": "export const Main=()=>null",
    "dist/skip.jsx": "invalid",
  });
  const c = await f.select();
  assert.equal(c.files, 5);
  assert.deepEqual(
    c.pages.map((p) => p.pattern),
    [
      "/customers",
      "/customers/:id?",
      null,
      "/customers/*",
      "/settings/billing",
      "/customers",
    ],
  );
  assert.deepEqual(c.pages[1].parameters, ["id"]);
  assert.ok(c.unresolved.some((x) => x.includes("Duplicate")));
  assert.ok(c.unresolved.some((x) => x.includes("Cannot parse")));
  assert.equal(
    c.components.find((x) => x.name === "Button").consumers.length,
    1,
  );
  assert.ok(c.components.find((x) => x.name === "Button").pages.length);
  for (const kind of ["story", "conditional", "hover", "variant", "disabled"])
    assert.ok(c.states.some((x) => x.kind === kind && x.status === "detected"));
  assert.deepEqual(
    c.animations.map((x) => x.kind),
    ["transition", "keyframes"],
  );
  const manual = ok(
    await f.p.registerRoute(c.id, "/#/orders?key=secret", "manual"),
  );
  assert.equal(manual.pattern, "/#/orders?key");
  fault(
    await f.p.registerRoute(c.id, "https://example.org", "manual"),
    "INVALID_INPUT",
  );
  ok(await f.p.rescan(c.id));
  assert.equal(f.registry.diagnostics(c.id).parsed, 0);
  await f.put("Button.tsx", "export const Button=()=>null");
  const next = ok(await f.p.rescan(c.id));
  assert.equal(f.registry.diagnostics(c.id).parsed, 1);
  assert.ok(f.registry.diagnostics(c.id).changed.includes("App.tsx"));
  assert.ok(next.pages.some((p) => p.id === manual.id));
});
test("M01.9 deletion, denied read, lost edit, repair and invalid encoding", async (t) => {
  const f = await prepare(t, { "package.json": app, "a.jsx": "hello" }),
    c = await f.select();
  const id = ok(await f.p.resolveFile(c.id, "a.jsx"));
  const file = await f.put("a.jsx", "world");
  assert.equal(ok(await f.p.read(c.id, id)).text, "world");
  fault(await f.p.describe(c.id), "STALE_REVISION");
  await chmod(file, 0);
  fault(await f.p.read(c.id, id), "STALE_REVISION");
  await chmod(file, 0o600);
  await rm(file);
  fault(await f.p.read(c.id, id), "STALE_REVISION");
  await f.put("a.jsx", Buffer.from([0xff]));
  fault(await f.p.rescan(c.id), "UNSUPPORTED");
  fault(await f.p.describe(c.id), "STALE_REVISION");
  await f.put("a.jsx", "repaired");
  ok(await f.p.rescan(c.id));
  assert.equal(ok(await f.p.read(c.id, id)).text, "repaired");
});
test(
  "M01.9 actual watcher detects atomic replacement, close drains writes and stops notifications",
  { timeout: 5000 },
  async (t) => {
    const f = await prepare(t, { "package.json": app, "a.jsx": "hello" }),
      c = await f.select();
    let events = 0;
    const signal = Promise.withResolvers();
    ok(
      await f.p.watch(c.id, () => {
        events++;
        signal.resolve();
      }),
    );
    await rename(await f.put("tmp.jsx", "changed"), join(f.root, "a.jsx"));
    await signal.promise;
    const count = events;
    ok(await f.p.close(c.id));
    await f.put("a.jsx", "late");
    assert.equal(events, count);
    const next = await f.select(),
      gate = Promise.withResolvers();
    const writing = f.registry.trackWrite(next.id, () => gate.promise);
    let closed = false;
    const done = f.p.close(next.id).then((r) => {
      ok(r);
      closed = true;
    });
    await new Promise((r) => setImmediate(r));
    assert.equal(closed, false);
    gate.resolve();
    await writing;
    await done;
    assert.equal(f.registry.diagnostics().watchers, 0);
  },
);
test("M01.9 lost watcher requests full rescan, recovers and ignores old emitter", async (t) => {
  const watchers = [];
  const f = await prepare(t, { "package.json": app }, (_path, _opts, fn) => {
    const w = Object.assign(new EventEmitter(), { close() {}, fn });
    watchers.push(w);
    return w;
  });
  const c = await f.select(),
    events = [];
  const stop = ok(await f.p.watch(c.id, (e) => events.push(e)));
  watchers[0].emit("error", Error("lost"));
  assert.deepEqual(events, ["rescan"]);
  ok(await f.p.rescan(c.id));
  assert.equal(watchers.length, 2);
  stop();
  watchers[1].fn("rename", "x.js");
  assert.deepEqual(events, ["rescan"]);
});

test("M01.12 scope profile joins actual file IDs, rejects drift and protects unknown routes", async (t) => {
  const text =
    'import {Route} from "react-router-dom";function Card(){return <article/>}function App(){return <Route path="/billing" element={<Card/>}/>}';
  const f = await prepare(t, { "package.json": app, "app.jsx": text });
  const c = await f.select(),
    file = c.components.find((x) => x.name === "Card").file;
  const lease = f.registry.lease(c.id);
  const mount = {
    project: c.id,
    generation: c.generation,
    file,
    revision: ok(await f.p.read(c.id, file)).revision,
    component: "app.jsx#Card",
    selected: "a",
    route: "/billing",
    theme: "default",
    conditions: ["md"],
    repeated: true,
    ids: ["a", "b"],
  };
  const inventory = {
    members: { "/billing": ["a", "b", "other"] },
    componentUses: ["a", "b"],
    pageUses: ["a", "b"],
    overrides: [],
    unknown: [],
    slots: {},
    page: "Billing",
    slot: "root",
    probe: 320,
    range: [768, 1024],
  };
  const profile = ok(await buildProfile(lease, mount, inventory));
  assert.deepEqual(profile.unknown, []);
  for (const bad of [
    { ids: ["a", "a"] },
    { ids: ["a"] },
    { project: "other" },
    { generation: 99 },
    { file: "app.jsx" },
    { revision: "old" },
  ]) {
    const r = await buildProfile(lease, { ...mount, ...bad }, inventory);
    assert.ok(
      ["AMBIGUOUS_SOURCE", "STALE_TARGET", "STALE_REVISION"].includes(
        r.error.code,
      ),
    );
  }
  fault(
    await buildProfile(lease, mount, { ...inventory, pageUses: ["a"] }),
    "STALE_TARGET",
  );
  await f.put("app.jsx", text + " // changed");
  fault(await buildProfile(lease, mount, inventory), "STALE_REVISION");
  await f.put("app.jsx", text);
  const resolve = componentResolver({
    file: join(f.root, "app.jsx"),
    profile,
    inspect: async () => ({
      ...mount,
      pageOwner: "Billing",
      slot: "root",
      theme: "dark",
    }),
    render: () => assert.fail("expired grant"),
  });
  await assert.rejects(resolve(), { code: "STALE_TARGET" });
  ok(await f.p.registerRoute(c.id, "/reports", "manual"));
  fault(await buildProfile(lease, mount, inventory), "STALE_REVISION");
  const renewed = f.registry.lease(c.id);
  assert.ok(
    ok(
      await buildProfile(
        renewed,
        { ...mount, generation: renewed.catalog.generation },
        inventory,
      ),
    ).unknown.length,
  );
});
test("M01.10 a stale or foreign mapper lease fails before use", async (t) => {
  const f = await prepare(t, {
    "package.json": app,
    "a.jsx": "const A=()=>null",
  });
  const c = await f.select(),
    lease = f.registry.lease(c.id);
  const mapper = ok(await createMapper(f.root, ["a.jsx"], [], { lease }));
  assert.equal(mapper.project, c.id);
  assert.equal(
    mapper.sourceIdentity("a.jsx").file,
    ok(await f.p.resolveFile(c.id, "a.jsx")),
  );
  await f.put("a.jsx", "const A=()=>1");
  fault(await createMapper(f.root, ["a.jsx"], [], { lease }), "STALE_REVISION");
  ok(await f.p.close(c.id));
  assert.equal(lease.valid(), false);
  fault(await createMapper(f.root, ["a.jsx"], [], { lease }), "OUTSIDE_ROOT");
});
test("M01.9 close during rescan and lost permission to the selected folder", async (t) => {
  const f = await prepare(t, { "package.json": app, "a.jsx": "hello" });
  const c = await f.select(),
    id = ok(await f.p.resolveFile(c.id, "a.jsx"));
  const work = f.p.rescan(c.id);
  fault(await f.p.rescan(c.id), "BUSY");
  ok(await f.p.close(c.id));
  fault(await work, "OUTSIDE_ROOT");
  const next = await f.select(),
    file = ok(await f.p.resolveFile(next.id, "a.jsx"));
  const old = f.root + "-old";
  await rename(f.root, old);
  t.after(() => rm(old, { recursive: true, force: true }));
  await f.put("a.jsx", "replacement");
  fault(await f.p.read(next.id, file), "OUTSIDE_ROOT");
  fault(await f.p.read(c.id, id), "OUTSIDE_ROOT");
});
test("M01.3 sibling workspace cannot read another app's file", async (t) => {
  const f = await prepare(t, { ...mono, "apps/service/src/App.tsx": "null" });
  const apps = ok(await f.discover()).filter((x) => x.label.includes("apps/"));
  const [a, b] = await Promise.all(
    apps.map(async (x) => ok(await f.p.selectWorkspace(x.id))),
  );
  const file = ok(await f.p.resolveFile(a.id, "src/App.tsx"));
  fault(await f.p.read(b.id, file), "OUTSIDE_ROOT");
});

test("M01.4–6 stale workspace lock and config cannot silently reuse evidence", async (t) => {
  const f = await prepare(t, {
    "package.json": app,
    "package-lock.json": "{}",
    "tsconfig.json": "{}",
    "main.jsx": "const x=1",
  });
  const c = await f.select(),
    lease = f.registry.lease(c.id);
  await f.put("tsconfig.json", '{"compilerOptions":{"jsx":"preserve"}}');
  fault(
    await createMapper(f.root, ["main.jsx"], [], { lease }),
    "STALE_REVISION",
  );
  ok(await f.p.rescan(c.id));
  await f.put("package-lock.json", '{"lockfileVersion":3}');
  fault(await f.p.rescan(c.id), "STALE_REVISION");
});
test("M01.8 statically named route arrays, hash routes and ambiguous patterns", async (t) => {
  const f = await prepare(t, {
    "package.json": app,
    "App.tsx": `
 import {createHashRouter,HashRouter,Route} from "react-router-dom";
 const rows=[{path:"/reports/:year?"},{path:unsafe(),loader:guard}]
 createHashRouter(rows)
 const fragment=<HashRouter><Route path="settings"/></HashRouter>`,
  });
  const c = await f.select();
  assert.deepEqual(
    c.pages.map((p) => p.pattern),
    ["/#/reports/:year?", null, "/#/settings"],
  );
  assert.ok(c.pages[1].unresolved);
});
test("M01.11 ambiguous default imports and malformed CSS stay visible", async (t) => {
  const f = await prepare(t, {
    "package.json": app,
    "x.css": "a { color: ",
    "page.tsx": 'import Other from "./lazy"; const Page=()=> <Other/>',
    "safe.css": "button:focus{animation-name:fade}",
  });
  const c = await f.select();
  assert.ok(c.unresolved.some((s) => s.includes("x.css")));
  assert.ok(
    c.unresolved.some(
      (s) => s.includes("lazy") || s.includes("Default import"),
    ),
  );
  assert.equal(c.animations.length, 1);
});
test("M01.9 rapid rescans, duplicate events and shutdown reject failed pending writes", async (t) => {
  const f = await prepare(t, {
    "package.json": app,
    "a.jsx": "export const A=()=>null",
  });
  const c = await f.select();
  const gate = Promise.withResolvers();
  const pending = f.registry.trackWrite(c.id, () => gate.promise);
  const refused = assert.rejects(pending, /write failure/);
  fault(await f.p.rescan(c.id), "BUSY");
  const closed = f.p.close(c.id);
  gate.reject(Error("write failure"));
  await refused;
  fault(await closed, "RECOVERY_REQUIRED");
  assert.equal(f.registry.diagnostics().sessions, 0);
});

test("M01.7 identical exported component names in unrelated modules keep separate caller lists", async (t) => {
  const f = await prepare(t, {
    "package.json": app,
    "a/Button.tsx": "export function Button(){return <button/>}",
    "b/Button.tsx": "export function Button(){return <button/>}",
    "page.tsx":
      'import {Button} from "./a/Button";export function Page(){return <><Button/><Button/></>}',
  });
  const c = await f.select(),
    buttons = c.components.filter((x) => x.name === "Button");
  assert.deepEqual(
    buttons.map((x) => x.consumers.length),
    [2, 0],
  );
});
test("M01.6 direct source access and an indexed mapper both reject a file under an unselected nested package", async (t) => {
  const f = await prepare(t, {
    "package.json": app,
    "other/package.json": app,
    "other/C.jsx": "null",
    "main.jsx": "null",
  });
  const c = await f.select(),
    lease = f.registry.lease(c.id);
  fault(await f.p.resolveFile(c.id, "other/C.jsx"), "OUTSIDE_ROOT");
  fault(
    await createMapper(f.root, ["main.jsx"], ["other/package.json"], { lease }),
    "OUTSIDE_ROOT",
  );
});
test(
  "M01.4 lockfile-only change above selected workspace triggers a rescan notification",
  { timeout: 4000 },
  async (t) => {
    const f = await prepare(t, mono);
    const app = ok(await f.discover()).find(
      (p) => p.framework === "react-vite",
    );
    const c = ok(await f.p.selectWorkspace(app.id));
    const change = Promise.withResolvers();
    ok(await f.p.watch(c.id, change.resolve));
    await f.put("package-lock.json", "{ }");
    const event = await Promise.race([
      change.promise,
      new Promise((r) => setTimeout(() => r("missed"), 1000)),
    ]);
    assert.equal(event, "rescan");
  },
);

test("M01.10 new build metadata invalidates mapping even with no watcher", async (t) => {
  const f = await prepare(t, {
    "package.json": app,
    "main.jsx": "export const Main=()=>null",
  });
  const c = await f.select(),
    lease = f.registry.lease(c.id);
  await f.put("vite.config.js", "throw Error('must not execute')");
  fault(
    await createMapper(f.root, ["main.jsx"], [], { lease }),
    "STALE_REVISION",
  );
  ok(await f.p.rescan(c.id));
  const fresh = f.registry.lease(c.id);
  assert.ok(fresh.inputsCurrent());
  await f.put("yarn.lock", "");
  assert.equal(fresh.inputsCurrent(), false);
});

test("M01.7 named workspace imports remain uncertain without reading the sibling", async (t) => {
  const f = await prepare(t, {
    ...mono,
    "packages/common/package.json": JSON.stringify({ name: "@suite/ui" }),
    "packages/common/Button.tsx": "export const Secret=()=>null",
    "apps/dashboard/src/Page.tsx":
      'import {Button} from "@suite/ui/button";export const Page=()=> <Button/>',
  });
  const project = ok(await f.discover()).find(
    (p) => p.framework === "react-vite",
  );
  const c = ok(await f.p.selectWorkspace(project.id));
  assert.ok(c.unresolved.some((s) => s.includes("Shared workspace")));
  assert.ok(!c.components.some((item) => item.name === "Secret"));
});

test("Next discovery never loads config, claims a Vite bridge or starts a server", async (t) => {
  const { agentSession } = await import("../runtime/agent.mjs");
  const { supervisor } = await import("../runtime/supervisor.mjs");
  const files = {
    "package.json": JSON.stringify({
      name: "next-app",
      packageManager: "npm@11",
      dependencies: { react: "*", next: "*", vite: "*" },
      scripts: { dev: "vite" },
    }),
    "next.config.mjs": "throw Error('must never execute')",
    "src/app/(accounts)/billing/page.tsx":
      "export default function Billing(){return null}",
    "src/app/users/[id]/page.jsx":
      "export default function User(){return null}",
    "src/app/[[...slug]]/page.jsx":
      "export default function Catch(){return null}",
    "src/app/@modal/page.jsx": "export default function Slot(){return null}",
    "src/app/api/route.ts": "export function GET(){}",
    "src/app/_hidden/page.jsx": "export default function Hidden(){return null}",
    "pages/docs/[...slug].tsx": "export default function Docs(){return null}",
    "pages/shop/index.jsx": "export default function Shop(){return null}",
    "pages/api/test.ts": "export default function handler(){}",
    "pages/_app.jsx": "export default function App(){return null}",
    ".next/server/pages/mistake.js": "throw Error('generated')",
  };
  const f = await prepare(t, files);
  const before = await snapshot(f.root);
  const c = await f.select();
  assert.equal(c.framework, "next");
  assert.deepEqual(
    c.pages
      .map((p) => p.pattern)
      .filter(Boolean)
      .sort(),
    ["/*?", "/billing", "/docs/*", "/shop", "/users/:id"],
  );
  assert.equal(c.pages.filter((p) => p.unresolved).length, 4);
  const selected = () => c.id,
    origin = "http://127.0.0.1:4200";
  const host = supervisor(f.registry, selected, origin);
  t.after(() => host.close());
  const agent = agentSession(f.registry, selected, host, origin, {});
  assert.equal((await agent.call("get_capabilities")).liveAdapter, false);
  assert.equal((await agent.call("connect")).framework, "next");
  const context = await agent.call("get_context", {});
  assert.equal(context.plugin, undefined);
  assert.equal(context.options, undefined);
  for (const [action, param] of [
    ["review", "dev"],
    ["attach", "http://127.0.0.1:5173"],
  ]) {
    await assert.rejects(
      host.handle(action, c.id, param),
      (e) => e.fault?.code === "UNSUPPORTED",
    );
  }
  assert.equal(host.running, false);
  assert.deepEqual(await snapshot(f.root), before);
});

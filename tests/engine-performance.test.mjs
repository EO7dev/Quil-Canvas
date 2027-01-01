import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile, link } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { openSources, originalSites, marker, mark } from "../runtime/sites.ts";
import {
  locate,
  remapVisualSite,
  visualSourcePlan,
} from "../runtime/visual.mjs";
import { hash, authorize } from "../src/engine/project/disk.ts";
import { index } from "../src/engine/project/indexing.ts";
import { cascade, rank } from "../src/engine/mapping/cascade.ts";
async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), "quil-cache-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return { dir, write: (name, text) => writeFile(join(dir, name), text) };
}
const file = "Card.tsx";
const source = (text, fileName = file) => ({
  file: fileName,
  text,
  revision: hash(text),
});
const fault = (code) => (e) => e.fault?.code === code;
function normalize(r) {
  if (r.site) delete r.site.trace.build.generation;
  return r;
}
test("P01/P10 indexed sites, ordered callers and read-only parity across fresh snapshots", async (t) => {
  const { dir, write } = await setup(t),
    scope = {};
  const text =
    "function Card(){return <article>🧭 &amp; café</article>} const view=<main><Card/><Card/></main>";
  await write(file, text);
  const open = () => openSources(dir, [file]);
  const p = open();
  const a = await originalSites(p, file, 0, scope);
  assert.equal(a.callers.length, 2);
  const original = a.site.trace.build.generation;
  a.callers[0].start = -1;
  a.site.trace.ranges[0].start = -1;
  a.site.opening.start = -1;
  p.close();
  await assert.rejects(originalSites(p, file, 0, scope), fault("STALE_TARGET"));
  for (const i of [0, 1, 0, 99]) {
    const fresh = open(),
      b = await originalSites(fresh, file, i, scope);
    if (b.site) assert.notEqual(b.site.trace.build.generation, original);
    assert.deepEqual(
      normalize(b),
      normalize(await originalSites(fresh, file, i)),
    );
    fresh.close();
  }
  const stale = open();
  await write(file, text.replace("café", "hola"));
  await assert.rejects(
    originalSites(stale, file, 0, scope),
    fault("STALE_REVISION"),
  );
  const current = open();
  assert.match(
    (await originalSites(current, file, 0, scope)).site.literalValue,
    /hola/,
  );
  await link(join(dir, file), join(dir, "Other.tsx"));
  await assert.rejects(
    originalSites(current, file, 0, scope),
    fault("OUTSIDE_ROOT"),
  );
  await rm(join(dir, "Other.tsx"));
  await write(file, 'const el=<article data-quil-site="bad"/>');
  await assert.rejects(
    originalSites(open(), file, 0, scope),
    fault("AMBIGUOUS_SOURCE"),
  );
  await write(file, "const el=<");
  await assert.rejects(originalSites(open(), file, 0, scope), SyntaxError);
  const code = "const el=<Card size={n}><div/></Card>";
  await write(file, code);
  const transformed = await mark(
    { environment: { name: "client" } },
    dir,
    join(dir, file),
    code,
    { ssr: false },
  );
  assert.match(transformed.code, /quil.preview.scalar/);
  assert.match(transformed.code, /data-quil-site/);
  assert.ok(transformed.map.mappings);
});
test("P02 reuse CSS syntax only, check winner, layer, source span, affected order and refusals", () => {
  const scope = {},
    file = "a.css",
    styles = [source(".a{width:12px}.b{width:16px}", file)];
  const rules = [".a", ".b"].map((selector) => ({
    matches: [{ selector, ids: ["a", "b"] }],
    active: true,
    accepted: ["width"],
    important: [],
    layer: null,
  }));
  const data = {
    sheets: [{ file, rules }],
    instance: "a",
    opaque: {},
    animated: {},
    overrides: {},
    parents: {},
    layers: ["base"],
  };
  function run(cached) {
    let winner;
    try {
      const result = cascade(
        data,
        "width",
        styles,
        cached ? { scope, winner: (w) => (winner = w) } : undefined,
      );
      if (!cached) {
        const w = rank(data, "width", styles).owner("a");
        winner = { conditions: w.conditions, layer: w.layer };
      }
      return { result, winner };
    } catch (e) {
      if (!e.fault) throw e;
      return e.fault.code;
    }
  }
  for (let i = 0; i < 128; i++) {
    rules[1].active = !!(i & 1);
    rules[0].layer = i & 2 ? "base" : null;
    rules[0].important = i & 4 ? ["width"] : [];
    data.animated = i & 8 ? { a: ["width"] } : {};
    data.overrides = i & 16 ? { b: ["all"] } : {};
    rules[1].matches[0].ids = i & 32 ? ["b"] : ["a", "b"];
    data.opaque = i & 64 ? { a: ["width"] } : {};
    assert.deepEqual(run(true), run(false));
  }
  data.opaque = {};
  data.animated = {};
  data.overrides = {};
  rules[0].important = [];
  rules[1].active = false;
  styles[0].text = ".a{width:var(--w)}.b{width:0px}";
  assert.equal(run(true), "DYNAMIC_SOURCE");
  styles[0].text = "@supports (display:flex){.a{width:2px}}.b{width:0px}";
  assert.equal(run(true), "UNSUPPORTED");
});
test("P03/P04 unchanged parent must still exist after eviction, edited text uses full remap", () => {
  const a = source("const x=<main><i/></main>"),
    key = marker(a, 8);
  const scope = {},
    first = locate(a, key, scope);
  assert.equal(locate({ ...a }, key, scope), first);
  assert.notEqual(locate({ ...a }, key, {}), first);
  for (let i = 0; i < 48; i++) {
    const b = source("const x=<main>" + i + "</main>");
    assert.equal(locate(b, marker(b, 8), scope).node.start, 8);
  }
  assert.equal(remapVisualSite(a, key, a.text, scope), key);
  assert.notEqual(locate(a, key, scope), first);
  assert.throws(
    () => remapVisualSite(a, randomUUID(), a.text, scope),
    fault("STALE_TARGET"),
  );
  assert.throws(
    () => locate({ ...a, text: "const x=42" }, key, scope),
    fault("STALE_TARGET"),
  );
  const next = source(" /* 🦉 */ " + a.text);
  assert.equal(
    remapVisualSite(a, key, next.text),
    marker(next, next.text.indexOf("<main")),
  );
  assert.throws(
    () => remapVisualSite(a, key, "const x=<main/>"),
    fault("STALE_TARGET"),
  );
});
test("P05 compare incremental component pages with forced graph rebuild for cycles, changed routes, missing and newly resolved modules", async (t) => {
  const { dir, write } = await setup(t);
  const candidate = {
    root: await authorize(dir),
    project: { id: randomUUID(), framework: "vite", technologies: [] },
    workspacePackages: new Set(),
  };
  const page = (p) =>
    'import {Route} from "react-router-dom";import {B} from "./B";export function App(){return <Route path="' +
    p +
    '" element={<B/>}/>;}';
  const b = 'import {C} from "./C";export function B(){return <C/>}';
  await write("App.jsx", page("/one"));
  await write("B.jsx", b);
  await write("Stable.jsx", "export function Stable(){return <p/>}");
  let snap = await index(candidate, undefined, [], () => {});
  for (const [name, text] of [
    ["App.jsx", page("/one")],
    ["C.jsx", 'import "./B";export function C(){return <div/>}'],
    ["App.jsx", page("/two")],
    ["B.jsx", b.replace("./C", "./D")],
    ["App.jsx", null],
    ["B.jsx", b],
  ]) {
    if (text === null) await rm(join(dir, name));
    else await write(name, text);
    snap = await index(candidate, snap, [], () => {}, null);
    const rebuilt = await index(
      candidate,
      { ...snap, reach: new Map() },
      [],
      () => {},
      null,
    );
    assert.deepEqual(snap.catalog.components, rebuilt.catalog.components);
    assert.ok(snap.reusedReach > 0);
    if (name === "App.jsx" && text === null)
      assert.ok(snap.catalog.components.every((c) => !c.pages.length));
  }
});
test("P06/P09 direct gesture parity across numeric values, property changes, revoked leases and disk drift", async (t) => {
  const { dir, write } = await setup(t),
    gesture = {},
    name = "pages/index.tsx";
  const { mkdir } = await import("node:fs/promises");
  await mkdir(join(dir, "pages"));
  const text =
    "export default function Page(){return <article style={{padding:16,width:200}}/>}";
  await write(name, text);
  const ref = { file: randomUUID(), revision: hash(text) },
    target = {
      ...ref,
      site: marker(source(text, name), text.indexOf("<article")),
    };
  let valid = true;
  const lease = {
    valid: () => valid,
    root: dir,
    projectId: randomUUID(),
    generation: 1,
    inputsCurrent: () => valid,
    pathFor: (id) => (id === ref.file ? name : null),
    resolve: () => ref,
    get authored() {
      throw Error("linear scan");
    },
  };
  const proof = {
    compiled: null,
    external: false,
    styles: { sheet: null, inline: true, conflict: false },
    instance: randomUUID(),
    document: randomUUID(),
    generation: 1,
    epoch: 1,
    routeInstance: randomUUID(),
    state: 1,
    layout: 1,
    activation: null,
    target,
    parent: null,
    index: 0,
    siblings: 1,
    parentCount: 0,
    count: 1,
    tag: "article",
    current: "16px",
    specified: "16px",
    viewport: 1280,
    viewportHeight: 720,
    activeStates: [],
    interactionPreview: null,
  };
  const input = {
    proof,
    property: "padding",
    value: 12,
    context: { kind: "base" },
  };
  for (const value of [8, 0, 10000, 44, 16, 23]) {
    input.value = value;
    const result = visualSourcePlan(lease, input, gesture);
    assert.deepEqual(result, visualSourcePlan(lease, input));
    assert.ok(result.get("instance").after.includes("padding:" + value + ","));
  }
  input.property = "width";
  Object.assign(proof, {
    property: "width",
    current: "200px",
    specified: "200px",
  });
  assert.deepEqual(
    visualSourcePlan(lease, input, gesture),
    visualSourcePlan(lease, input),
  );
  proof.count = 2;
  assert.ok(!visualSourcePlan(lease, input, gesture).has("instance"));
  proof.count = 1;
  valid = false;
  assert.throws(
    () => visualSourcePlan(lease, input, gesture),
    fault("OUTSIDE_ROOT"),
  );
  valid = true;
  await write(name, text.replace("200", "211"));
  assert.throws(
    () => visualSourcePlan(lease, input, gesture),
    fault("STALE_REVISION"),
  );
});
test("P02 empty matches still validate selector arity, escaped properties and layer order", () => {
  const scope = {},
    sheet = {
      file: "x.css",
      rules: [
        {
          active: true,
          matches: [{ selector: ".x", ids: [] }],
          accepted: ["width"],
          important: [],
          layer: null,
        },
      ],
    };
  const data = {
    instance: "a",
    sheets: [sheet],
    opaque: {},
    animated: {},
    parents: {},
    overrides: {},
    layers: [],
  };
  const inspect = (text) =>
    cascade(data, "width", [source(text, sheet.file)], { scope });
  for (let i = 0; i < 2; i++) {
    assert.throws(() => inspect(".x{width:2px}"), fault("UNMAPPED"));
    assert.throws(() => inspect(".x,.y{width:2px}"), fault("AMBIGUOUS_SOURCE"));
    assert.throws(() => inspect(".x{w\\69 dth:2px}"), fault("UNSUPPORTED"));
    sheet.rules[0].layer = "missing";
    assert.throws(() => inspect(".x{width:2px}"), fault("UNSUPPORTED"));
    sheet.rules[0].layer = null;
  }
});

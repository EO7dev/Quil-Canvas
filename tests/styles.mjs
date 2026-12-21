import { test } from "node:test";
import assert from "node:assert/strict";
import { resolve, join } from "node:path";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { createServer } from "vite";
import { openPreview } from "./preview.mjs";
import { createMapper } from "../src/engine/mapping/index.ts";
function ok(r) {
  assert.equal(r.ok, true, JSON.stringify(r.error));
  return r.value;
}
function denied(r, code) {
  assert.equal(r.ok, false);
  assert.equal(r.error.code, code);
  assert.ok(r.error.nextAction);
}
const scope = await readFile("tests/fixtures/scope/scope.css", "utf8");
async function fixture(t, extra = "", hash = "one", same = false) {
  const root = await mkdtemp(resolve(".test-styles-"));
  const files = {
    "index.html":
      '<div id="root"></div><script type="module" src="/main.jsx"></script>',
    "main.jsx": `import React from 'react';import {createRoot} from 'react-dom/client';import "./theme.css";import styles from './card.module.css';createRoot(document.querySelector('#root')).render(<><main id="billing"><article id="b1" className="product">1</article><article id="b2" className="product">2</article><article id="b3" className="product">3</article><div id="alias">Alias</div></main><main id="reports"><article id="r1" className="product">4</article><article id="r2" className="product">5</article></main><div id="other" className="other">Other</div><div id="module" className={styles.card}>Module</div><div id="probe">Probe</div></>)`,
    "theme.css": scope + "\n" + extra,
    "base.module.css": ".base { padding: 6px; }",
    "card.module.css": same
      ? await readFile("tests/fixtures/scope/card.module.css", "utf8")
      : '.card { composes: base from "./base.module.css"; border-radius: 8px; }',
  };
  for (const [file, text] of Object.entries(files))
    await writeFile(join(root, file), text);
  const mapper = ok(
    await createMapper(root, Object.keys(files).slice(1), [], { styles: true }),
  );
  const calls = [];
  const server = await createServer({
    root,
    configFile: false,
    cacheDir: join(root, "cache"),
    logLevel: "error",
    plugins: [mapper.plugin],
    server: { host: "127.0.0.1", port: 0, hmr: false },
    css: {
      modules: {
        hashPrefix: hash,
        getJSON(...args) {
          calls.push(args);
        },
      },
    },
  });
  t.after(async () => {
    await server.close();
    await mapper.close();
    await rm(root, { recursive: true, force: true });
  });
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  const page = await openPreview(t);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(origin);
  await page.locator("#module").waitFor({ timeout: 6000 });
  const session = ok(await mapper.attach(page, origin));
  async function pick(id) {
    const box = await page.locator("#" + id).boundingBox();
    return ok(await session.select({ x: box.x + 2, y: box.y + 2 })).observation;
  }
  async function inspect(id, prop) {
    return session.explainStyle(await pick(id), prop);
  }
  async function unchanged() {
    for (const [file, text] of Object.entries(files))
      assert.equal(await readFile(join(root, file), "utf8"), text);
    assert.deepEqual(errors, []);
  }
  return { root, files, session, page, calls, pick, inspect, unchanged };
}
test("real Vite composition attributes each original value", async (t) => {
  const { calls, inspect, files, unchanged } = await fixture(t);
  for (const [property, file, literal] of [
    ["padding", "base.module.css", "6px"],
    ["border-radius", "card.module.css", "8px"],
  ]) {
    const result = ok(await inspect("module", property));
    const { owner } = result;
    assert.equal(owner.file, file);
    assert.equal(owner.start, files[file].indexOf(literal));
    assert.equal(files[file].slice(owner.start, owner.end), literal);
    assert.equal(result.readOnly, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].length, 3);
    assert.deepEqual(result.exports.card, calls[0][1].card.split(" "));
    assert.equal(result.exports.card.length, 2);
    console.log(result.exports, owner);
  }
  await unchanged();
});
test("resolve aliases at their defining element and disclose the actual fallback", async (t) => {
  const { inspect, unchanged } = await fixture(t);
  const result = ok(await inspect("alias", "padding"));
  assert.equal(result.value, "12px");
  assert.deepEqual(
    result.tokens.map((x) => [x.name, x.context, x.value]),
    [
      ["--pad", ":root", "12px"],
      ["--space", ":root", "12px"],
    ],
  );
  assert.equal(result.tokens[1].selected, "28px");
  assert.deepEqual(result.fallbacks, []);
  const card = ok(await inspect("b1", "width"));
  assert.deepEqual(card.fallbacks, ["--local-width", "--page-width"]);
  assert.equal(card.value, "320px");
  await unchanged();
});
const inventory = {
  instance: "b1",
  page: ["b1", "b2", "b3"],
  global: ["b1", "b2", "b3", "r1", "r2"],
};
async function choices({ session, pick }) {
  return ok(await session.explainStyle(await pick("b1"), "width", inventory));
}
test("independent inventory, exact scoped sources and expired decisions", async (t) => {
  const f = await fixture(t);
  const result = await choices(f);
  const targets = result.scopes.map((s) => s.source);
  assert.deepEqual(
    targets.map((s) => s.value),
    ["initial", "initial", "320px"],
  );
  assert.deepEqual(
    targets.map((s) => s.selector),
    ["#b1", "#billing", ".product"],
  );
  assert.deepEqual(
    result.scopes.map((s) => s.enabled),
    [false, false, false],
  );
  for (const item of result.scopes) {
    const actual = result.candidates.find(
      (c) => c.source.start === item.source.start,
    ).affected;
    assert.deepEqual(actual.toSorted(), [...item.expected].sort());
    console.log(
      item.scope,
      item.source.start,
      item.source.end,
      item.expected,
      actual,
    );
  }
  const before = await f.pick("b1");
  await f.page.addStyleTag({ content: "#b1 {width:320px}" });
  denied(
    await f.session.explainStyle(before, "width", inventory),
    "STALE_TARGET",
  );
  denied(await f.inspect("b1", "width"), "UNSUPPORTED");
  await f.unchanged();
  const alias = await f.pick("alias");
  await writeFile(join(f.root, "theme.css"), scope + "/* external */");
  denied(await f.session.explainStyle(alias, "padding"), "STALE_REVISION");
  assert.equal(
    await readFile(join(f.root, "theme.css"), "utf8"),
    scope + "/* external */",
  );
});
test("a provider shared with Reports cannot be a page option", async (t) => {
  const f = await fixture(t, "#billing, #reports {--page-width:initial;}");
  const result = await choices(f);
  assert.equal(result.scopes[1].source, null);
  assert.match(result.scopes[1].reason, /shared/);
  assert.ok(result.scopes[0].source);
  assert.ok(result.scopes[2].source);
  await f.unchanged();
});
test("protect overrides and disclose token consumers outside Card", async (t) => {
  const f = await fixture(
    t,
    "#b3 { width: 300px } .product,.other {width:var(--brand-width)} :root {--brand-width:320px}",
  );
  const result = await choices(f);
  assert.deepEqual(result.overrides, ["b3"]);
  assert.equal(result.scopes[1].source, null);
  assert.equal(result.scopes[2].source, null);
  assert.match(result.scopes[1].reason, /override/);
  assert.deepEqual(
    result.candidates
      .find((c) => c.source.property === "--brand-width")
      .affected.toSorted(),
    ["b1", "b2", "other", "r1", "r2"],
  );
  await f.unchanged();
});
test("active theme layer, constrained geometry, equal declarations, longhand conflicts", async (t) => {
  const f = await fixture(
    t,
    "@layer theme { @media (min-width: 400px) { :root.dark { --brand: 14px; } } } #alias {padding: var(--brand, 5px)} #probe {max-width: 240px} #other {padding: 8px; padding-left: 8px}",
  );
  await f.page.evaluate(() => {
    document.documentElement.className = "dark";
    document.documentElement.dataset.theme = "dark";
  });
  const theme = ok(await f.inspect("alias", "padding"));
  assert.equal(theme.value, "14px");
  assert.equal(theme.tokens[0].owner.layer, "theme");
  assert.deepEqual(theme.tokens[0].owner.conditions, ["(min-width: 400px)"]);
  assert.deepEqual(theme.theme, ["dark"]);
  const old = await f.pick("alias");
  await f.page.evaluate(() => (document.documentElement.className = ""));
  denied(await f.session.explainStyle(old, "padding"), "STALE_TARGET");
  assert.equal(ok(await f.inspect("alias", "padding")).value, "5px");
  const probe = ok(await f.inspect("probe", "width"));
  assert.equal(probe.layoutPermission, false);
  assert.equal(probe.value, "302px");
  assert.equal(probe.owner.start, scope.lastIndexOf("302px"));
  assert.equal(probe.computed, "240px");
  denied(await f.inspect("other", "padding"), "AMBIGUOUS_SOURCE");
  await f.unchanged();
});
test("missing, invalid, cyclic and registered values stay unresolved", async (t) => {
  const f = await fixture(
    t,
    '@property --registered {syntax:"<length>";inherits:false;initial-value:4px} :root {--a:var(--b);--b:var(--a);--registered:30px;--runtime:11px} #b1{height:var(--missing)} #b2{height:var(--a,34px)} #b3{height:var(--registered)} #r1{height:var(--runtime)} #r2{--bad:red;height:var(--bad)}',
  );
  await f.page.evaluate(() =>
    CSS.registerProperty({
      name: "--runtime",
      syntax: "<length>",
      inherits: false,
      initialValue: "7px",
    }),
  );
  for (const [id, pattern] of [
    ["b1", /Missing/],
    ["b2", /Cyclic/],
    ["b3", /Registered/],
    ["r1", /differs/],
    ["r2", /invalid/],
  ]) {
    const failure = await f.inspect(id, "height");
    denied(failure, "UNSUPPORTED");
    assert.match(failure.error.message, pattern);
  }
  assert.equal(ok(await f.inspect("module", "padding")).value, "6px");
  await f.unchanged();
});
test("same-file declarations survive different Vite hashes", async (t) => {
  const observed = [];
  for (const hash of ["first", "second"]) {
    const f = await fixture(t, "", hash, true);
    const a = ok(await f.inspect("module", "padding")),
      b = ok(await f.inspect("module", "border-radius"));
    assert.deepEqual(
      [a.owner.start, a.owner.end, b.owner.start, b.owner.end],
      [17, 20, 63, 66],
    );
    observed.push(a.exports.card.join(" "));
    await f.unchanged();
  }
  assert.notEqual(...observed);
});
test("a compound expression cannot masquerade as a single token and inheritance uses the parent's context", async (t) => {
  const f = await fixture(
    t,
    "#billing{padding:var(--space)} #b1{--space:44px;padding:inherit} #b2{padding:var(--space,3px) var(--space)}",
  );
  denied(await f.inspect("b2", "padding"), "UNSUPPORTED");
  const inherited = ok(await f.inspect("b1", "padding"));
  assert.equal(inherited.computed, "28px");
  assert.equal(inherited.value, "28px");
  await f.unchanged();
});

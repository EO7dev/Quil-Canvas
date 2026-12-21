import { test } from "node:test";
import assert from "node:assert/strict";
import { resolve, join } from "node:path";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { createServer, build } from "vite";
import tailwind from "@tailwindcss/vite";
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
const sizes = [767, 768, 900, 1023, 1024, 1280];
const base = "w-64 md:w-80 lg:w-96";
function file(classes = base, extra = "") {
  return `import React from 'react';import {createRoot} from 'react-dom/client';import './app.css';
createRoot(document.getElementById('root')).render(<><article id="selected" className="${classes}">Selected</article><article id="sibling" className="${base}">Sibling</article>${extra}</>)`;
}
async function fixture(
  t,
  jsx,
  { prefix = "", scale = 4, md = 768, scan = "./main.jsx", extra = "" } = {},
) {
  const root = await mkdtemp(resolve(".test-tailwind-"));
  const option = prefix ? " prefix(" + prefix + ")" : "";
  const css = `@import "tailwindcss/utilities.css" layer(utilities) source(none)${option};
@source "${scan}";
@theme${option} { --spacing: ${scale}px; --breakpoint-md: ${md}px; --breakpoint-lg: 1024px; }
${extra}`;
  const files = {
    "index.html":
      '<div id="root"></div><script type="module" src="/main.jsx"></script>',
    "main.jsx": jsx,
    "app.css": css,
    "options.json": "{}",
    "empty.jsx": "export default null",
  };
  for (const [name, text] of Object.entries(files))
    await writeFile(join(root, name), text);
  const mapper = ok(
    await createMapper(
      root,
      ["main.jsx", "app.css", "empty.jsx"],
      ["options.json"],
      { tailwind: "app.css" },
    ),
  );
  const config = {
    root,
    configFile: false,
    cacheDir: join(root, "cache"),
    logLevel: "error",
    plugins: [tailwind(), mapper.plugin],
    server: { host: "127.0.0.1", port: 0, hmr: false },
  };
  const server = await createServer(config);
  t.after(async () => {
    await server.close();
    await mapper.close();
    await rm(root, { recursive: true, force: true });
  });
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  const page = await openPreview(t);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(origin);
  await page.locator("#selected").waitFor({ timeout: 8000 });
  const session = ok(await mapper.attach(page, origin));
  async function pick(width, id = "selected") {
    await page.setViewportSize({ width, height: 800 });
    const box = await page.locator("#" + id).boundingBox();
    return ok(await session.select({ x: box.x + 2, y: box.y + 2 })).observation;
  }
  async function trace(width, id) {
    return session.tailwindWidth(await pick(width, id), 336);
  }
  async function unchanged() {
    for (const [name, text] of Object.entries(files))
      assert.equal(await readFile(join(root, name), "utf8"), text);
    assert.deepEqual(errors, []);
  }
  async function production() {
    const bundle = await build({
      ...config,
      plugins: [tailwind(), mapper.plugin],
      build: { write: false, minify: false, cssMinify: false },
    });
    const outputs = bundle.output ?? bundle[0].output;
    assert.ok(!outputs.some((o) => o.code?.includes("data-quil-site")));
    return outputs.find((o) => o.fileName.endsWith(".css")).source;
  }
  return { root, session, page, pick, trace, production, unchanged };
}
test("clean Vite compilers agree on a one-token candidate and preserve the sibling", async (t) => {
  const before = file();
  const f = await fixture(t, before);
  const proof = ok(await f.trace(900));
  assert.equal(proof.token, "md:w-80");
  assert.deepEqual(proof.range, [768, 1024]);
  const { start, end, replacement } = proof.candidate;
  assert.equal(replacement, "md:w-[336px]");
  assert.equal(before.slice(start, end), "md:w-80");
  const after = before.slice(0, start) + replacement + before.slice(end);
  assert.equal(after, before.replace("md:w-80", replacement));
  const g = await fixture(t, after);
  for (const width of sizes) {
    const a = ok(await f.trace(width)),
      b = ok(await g.trace(width));
    const expected = width < 768 ? 256 : width < 1024 ? 320 : 384;
    assert.equal(a.pixels, expected);
    assert.equal(b.pixels, expected === 320 ? 336 : expected);
    for (const fixture of [f, g])
      assert.equal(ok(await fixture.trace(width, "sibling")).pixels, expected);
    console.log(width, a.selector, a.range, a.pixels, b.pixels, expected);
  }
  console.log(proof);
  assert.doesNotMatch(await f.production(), /336px/);
  assert.match(await g.production(), /336px/);
  await f.unchanged();
  await g.unchanged();
});
test("read configured scale, prefix, custom breakpoint, importance and unlimited upper range", async (t) => {
  const f = await fixture(t, file("tw:lg:w-96 tw:md:w-80! tw:w-64"), {
    prefix: "tw",
    md: 840,
    scale: 5,
  });
  const a = ok(await f.trace(839)),
    b = ok(await f.trace(840)),
    c = ok(await f.trace(1280));
  assert.equal(a.pixels, 320);
  assert.equal(b.pixels, 400);
  assert.equal(c.token, "tw:md:w-80!");
  assert.deepEqual(c.range, [840, null]);
  assert.equal(c.candidate.replacement, "tw:md:w-[336px]!");
  assert.equal(c.compiler.scale, 5);
  assert.equal(c.compiler.prefix, "tw");
  assert.ok(c.scopes.every((s) => !s.enabled && s.reason));
  await f.unchanged();
});
test("reverse order, open end, invalid syntax, repeated tokens, spreads and size coupling", async (t) => {
  const extra = `<div id="reverse" className="lg:w-96 md:w-80 w-64">Reverse</div>
<div id="dynamic" className={'w-'+64}>Dynamic</div>
<div id="spread" className="w-64" {...{className:'w-64'}}>Spread</div>
<div id="duplicate" className="w-64 w-64">Duplicate</div>
<div id="arbitrary" className="[&]:w-64">Arbitrary</div>
<div id="coupled" className="size-11">Coupled</div>
<div id="missing" className="w-64 md:w-unknown">Missing</div>`;
  const f = await fixture(t, file("md:w-80 w-64", extra));
  assert.deepEqual(ok(await f.trace(1280)).range, [768, null]);
  assert.equal(ok(await f.trace(900, "reverse")).token, "md:w-80");
  for (const [name, code] of [
    ["dynamic", "DYNAMIC_SOURCE"],
    ["spread", "DYNAMIC_SOURCE"],
    ["duplicate", "AMBIGUOUS_SOURCE"],
    ["arbitrary", "UNSUPPORTED"],
    ["coupled", "UNSUPPORTED"],
    ["missing", "UNSUPPORTED"],
  ])
    denied(await f.trace(900, name), code);
  const coupled = await f.pick(900, "coupled");
  assert.equal(coupled.computed.height, "44px");
  assert.equal(coupled.computed.width, "44px");
  assert.equal(ok(await f.trace(900, "reverse")).pixels, 320);
  await f.unchanged();
});
test("exclude stale preview, container, theme, viewport and dependency evidence even at equal width", async (t) => {
  const f = await fixture(t, file());
  for (const action of [
    () => f.page.setViewportSize({ width: 901, height: 800 }),
    () =>
      f.page.evaluate(() => (document.documentElement.dataset.theme = "dark")),
    () =>
      f.page.evaluate(
        () => (document.querySelector("#root").style.maxWidth = "600px"),
      ),
    () => f.page.addStyleTag({ content: "#selected {width:320px}" }),
  ]) {
    const observation = await f.pick(900);
    await action();
    assert.equal(
      await f.page.locator("#selected").evaluate((el) => el.offsetWidth),
      320,
    );
    denied(await f.session.tailwindWidth(observation, 336), "STALE_TARGET");
  }
  denied(await f.trace(900), "AMBIGUOUS_SOURCE");
  await f.unchanged();
  const old = await f.pick(900);
  await writeFile(join(f.root, "options.json"), '{"changed":true}');
  denied(await f.session.tailwindWidth(old, 336), "STALE_REVISION");
});
test("fresh excluded scan, compiler directives and competing project CSS", async (t) => {
  for (const options of [
    { scan: "./empty.jsx" },
    { extra: "@utility mystery {width:320px;}" },
    { extra: "#selected {width:320px}" },
  ]) {
    const f = await fixture(t, file(), options);
    denied(await f.trace(900), "UNSUPPORTED");
    await f.unchanged();
  }
});
test("an inactive user rule could split the proposed range", async (t) => {
  const f = await fixture(t, file());
  await f.page.addStyleTag({
    content: "@media(min-width:950px){#selected{width:300px}}",
  });
  denied(await f.trace(900), "AMBIGUOUS_SOURCE");
  await f.unchanged();
});
test("duplicate utilities at one breakpoint cannot safely predict the replacement order", async (t) => {
  const f = await fixture(t, file("w-64 md:w-80 md:w-96"));
  denied(await f.trace(900), "AMBIGUOUS_SOURCE");
  await f.unchanged();
});

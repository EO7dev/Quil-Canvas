import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, build } from "vite";
import { join, resolve } from "node:path";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import MagicString from "magic-string";
import { openPreview } from "./preview.mjs";
import { createMapper } from "../src/engine/mapping/index.ts";

const view =
  '\uFEFFimport React from "react"\r\n// 📐\r\nexport function View(){return <h1 title="A &amp; B">Résumé 🌱</h1>}\r\n';
const originals = {
  "index.html":
    '<div id="root"></div><script type="module" src="/main.jsx"></script>',
  "main.jsx":
    'import React from "react";import {createRoot} from "react-dom/client";import {View} from "./view.jsx";import {Broken} from "./broken.jsx";createRoot(document.getElementById("root")).render(<><View/><Broken/><button onClick={e=>e.currentTarget.disabled=true}>OK</button></>)',
  "view.jsx": view,
  "broken.jsx":
    'import React from "react";export function Broken(){return <b>Unverified</b>}',
  "package-lock.json": "{}",
};
function ok(result) {
  assert.equal(result.ok, true, JSON.stringify(result.error));
  return result.value;
}
test("three live Vite transforms retain exact JSX ownership and isolate a broken neighbor", async (t) => {
  const root = await mkdtemp(resolve(".test-trace-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (const [name, body] of Object.entries(originals))
    await writeFile(join(root, name), body);
  const mapper = ok(
    await createMapper(
      root,
      ["main.jsx", "view.jsx", "broken.jsx"],
      ["package-lock.json"],
    ),
  );
  t.after(() => mapper.close());
  function stage(label) {
    return mapper.trackTransform(label, (code, id) => {
      if (!/\/(view|broken)\.jsx$/.test(id)) return null;
      const m = new MagicString(code);
      m.prepend("// " + label + "\n");
      const missing = id.endsWith("broken.jsx") && label === "middle";
      return {
        code: m.toString(),
        map: missing
          ? null
          : m
              .generateMap({ hires: true, source: id, includeContent: true })
              .toString(),
      };
    });
  }
  const config = {
    root,
    configFile: false,
    cacheDir: join(root, "cache"),
    logLevel: "error",
    plugins: [stage("first"), stage("middle"), stage("last"), mapper.plugin],
    optimizeDeps: {
      noDiscovery: true,
      include: [
        "react",
        "react-dom/client",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
      ],
    },
  };
  const server = await createServer({
    ...config,
    server: { host: "127.0.0.1", port: 0, hmr: false },
  });
  t.after(() => server.close());
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  const page = await openPreview(t);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(origin);
  await page.locator("h1").waitFor({ timeout: 6000 });
  const session = ok(await mapper.attach(page, origin));
  async function pick(selector) {
    const box = await page.locator(selector).boundingBox();
    return ok(await session.select({ x: box.x + 3, y: box.y + 3 }));
  }
  const selection = await pick("h1");
  assert.ok(selection.jsx, JSON.stringify(mapper.traceFor("view.jsx")));
  const { observation, jsx } = selection;
  assert.equal(jsx.component, "View");
  assert.equal(jsx.invocationCandidates[0].file, "main.jsx");
  assert.equal(
    view.slice(jsx.opening.start, jsx.opening.end),
    '<h1 title="A &amp; B">',
  );
  const binding = ok(
    await session.mapping.resolve(observation, "text", "instance"),
  );
  assert.equal(binding.owner.file, "view.jsx");
  assert.equal(view.slice(binding.span.start, binding.span.end), "Résumé 🌱");
  assert.equal(binding.span.start, view.indexOf("Résumé"));
  assert.equal(binding.dependencies.at(-1).file, "package-lock.json");
  const { ranges, build: trace } = jsx.trace;
  assert.equal(trace.environment, "client");
  assert.deepEqual(
    trace.stages.map((s) => s.name),
    ["first", "middle", "last"],
  );
  assert.deepEqual(
    ranges.map((r) => r.start),
    [
      view.indexOf("<h1"),
      view.indexOf("<h1") + 9,
      view.indexOf("<h1") + 19,
      view.indexOf("<h1") + 27,
    ],
  );
  assert.equal(trace.stages[1].input, trace.stages[0].output);
  assert.equal(trace.stages[2].input, trace.stages[1].output);
  assert.match(trace.config, /^[0-9a-f]{64}$/);
  console.log(JSON.stringify(jsx.trace));
  const denied = await pick("b");
  assert.equal(denied.jsx, null);
  assert.match(mapper.traceFor("broken.jsx").error, /middle: missing map/);
  const failure = await session.mapping.resolve(
    denied.observation,
    "text",
    "instance",
  );
  assert.equal(failure.error.code, "UNMAPPED");
  assert.ok(failure.error.nextAction);
  await page.locator("button").click();
  assert.ok(await page.locator("button").isDisabled());
  const built = await build({
    ...config,
    build: { write: false, minify: false },
  });
  for (const asset of [built].flat().flatMap((b) => b.output)) {
    assert.doesNotMatch(
      String(asset.code ?? asset.source),
      /data-quil-site|quil-session|quil-read-only|traceFor/,
    );
    assert.doesNotMatch(
      Object.keys(asset.modules ?? {}).join(" "),
      /src[\\/]engine|playwright-core/,
    );
  }
  for (const [name, body] of Object.entries(originals))
    assert.equal(await readFile(join(root, name), "utf8"), body);
  const current = await pick("h1");
  const pending = session.mapping.resolve(
    current.observation,
    "text",
    "instance",
  );
  server.config.resolve.alias.push({ find: "app", replacement: "/another" });
  const stale = await pending;
  assert.equal(stale.error.code, "STALE_REVISION");
  assert.match(stale.error.nextAction, /reopen/i);
  server.config.resolve.alias.pop();
  assert.equal(
    (await session.mapping.resolve(current.observation, "text", "instance"))
      .error.code,
    "STALE_REVISION",
  );
  assert.deepEqual(errors, []);
});

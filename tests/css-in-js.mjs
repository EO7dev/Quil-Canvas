import { test } from "node:test";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { mkdir, mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { build, createServer } from "vite";
import { createMapper } from "../src/engine/mapping/index.ts";
import { openPreview } from "./preview.mjs";
import { ok, html } from "./shared-preview.mjs";
import { hydrate } from "./injected-build.mjs";
import { scopedEdits } from "../desktop/scoped.mjs";
import { componentResolver } from "../desktop/component.mjs";
import { askScope } from "../src/editor/scope-dialog.mjs";
import { revision } from "../desktop/transaction.mjs";
import { parse } from "@babel/parser";
import { styleIndex } from "../src/engine/runtime/css-in-js.ts";
import { openSources } from "../src/engine/project/sources.ts";
import { attempt } from "../src/engine/mapping/result.ts";
import { resolveConfig } from "vite";
const expressions = {
  "@emotion/styled":
    'styled.article({width:"256px","@media (min-width: 768px)":{width:"var(--local, var(--page, 320px))"},"@media (min-width: 1024px)":{width:"384px"}})',
  "styled-components":
    "styled.article`width:256px;@media (min-width:768px){width:var(--local, var(--page, 320px));}@media (min-width:1024px){width:384px;}`",
};
function source(library, amount = 0) {
  return `import React,{useState} from "react"
import {createRoot} from "react-dom/client"
import styled from "${library}"
const Skin=${expressions[library]}
function Card(p){const [count,setCount]=useState(0);return <Skin id={p.id} style={{"--local":p.width}} onClick={()=>setCount(count+1)}>Balance {count}</Skin>}
function Billing(){const pageWidth="initial";return <section style={{"--page":pageWidth}}><Card id="b1" width="initial"/><Card id="b2"/><Card id="b3"/></section>}
function Reports(){return <><Card id="r1"/><Card id="r2"/></>}
function App(){return <>{location.pathname==="/billing"?<Billing/>:<Reports/>}<article id="other">Other</article></>}
createRoot(document.querySelector("#root")).render(${amount ? `Array.from({length:${amount}},(_,i)=><Card key={i} id={"n"+i}/>)` : "<App/>"})`;
}
async function fixture(t, text, plugins = [], hmr = false) {
  const root = await mkdtemp(resolve(".test-injected-"));
  const file = join(root, "main.jsx");
  await writeFile(file, text);
  await writeFile(join(root, "index.html"), html);
  const started = performance.now();
  const mapper = ok(
    await createMapper(root, ["main.jsx"], ["index.html"], {
      cssInJs: true,
      react: true,
    }),
  );
  // Isolate Vite's optimized dependencies across concurrently running fixtures.
  const server = await createServer({
    cacheDir: join(root, "node_modules", ".vite"),
    root,
    configFile: false,
    logLevel: "error",
    plugins: [mapper.plugin, ...plugins],
    server: { host: "127.0.0.1", port: 0, hmr },
  });
  t.after(async () => {
    await server.close();
    await mapper.close();
    await rm(root, { recursive: true, force: true });
  });
  await server.listen();
  const indexingStart = performance.now();
  if (process.env.QUIL_BENCH)
    assert.ok(
      (await server.transformRequest("/main.jsx"))?.code.includes(
        "data-quil-site",
      ),
    );
  const indexMs = performance.now() - indexingStart;
  const page = await openPreview(t);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (response) => {
    if (response.status() >= 400)
      errors.push(response.status() + " " + response.url());
  });
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  await page.setViewportSize({ width: 900, height: 900 });
  await page.goto(origin + "/billing");
  await page.locator("article").first().waitFor({ timeout: 6000 });
  let session = ok(await mapper.attach(page, origin));
  const pick = async () =>
    ok(await session.select({ x: 10, y: 10 })).observation;
  const observation = await pick();
  const cold = performance.now() - started;
  return {
    page,
    file,
    root,
    pick,
    get session() {
      return session;
    },
    async reattach() {
      session = ok(await mapper.attach(page, origin));
    },
    observation,
    errors,
    cold,
    indexMs,
  };
}
for (const library of Object.keys(expressions)) {
  test(
    library + " resolves original declaration, cache, insertion and expiry",
    async (t) => {
      const text = source(library);
      const f = await fixture(t, text);
      const result = ok(await f.session.cssInJsWidth(f.observation));
      assert.equal(result.owner.start, text.indexOf("320px"));
      assert.deepEqual(result.consumers, ["b1", "b2", "b3"]);
      assert.equal(result.computed, "320px");
      assert.deepEqual(
        result.rules.map((r) => r.min),
        [0, 768, 1024],
      );
      console.log(
        library,
        result.version,
        result.owner,
        result.rules.map((r) => [r.selector, r.cache, r.order]),
      );
      const mount = ok(await f.session.componentMount(f.observation));
      assert.equal(mount.selected, "b1");
      await f.page.evaluate(() =>
        document.querySelector("style").before(document.createElement("style")),
      );
      assert.equal(
        (await f.session.cssInJsWidth(f.observation)).error.code,
        "STALE_TARGET",
      );
      const newer = await f.pick();
      await f.page.evaluate(() => {
        const node = document.querySelector(
          "style[data-styled],style[data-emotion]",
        );
        node.replaceWith(node.cloneNode(true));
      });
      assert.equal(
        (await f.session.cssInJsWidth(newer)).error.code,
        "STALE_TARGET",
      );
      assert.deepEqual(f.errors, []);
      assert.equal(await readFile(f.file, "utf8"), text);
    },
  );
}
for (const library of Object.keys(expressions))
  test(library + " production hydration preserves state", async (t) => {
    const page = await openPreview(t);
    const samples = await hydrate(page, source(library));
    assert.deepEqual(
      samples.slice(0, 6).map((s) => s.items[0].width),
      [256, 320, 320, 320, 384, 384],
    );
    await assert.rejects(
      hydrate(page, source(library), true),
      /Hydration mismatch/,
    );
  });
const labels = {
  instance: "This instance only",
  page: "Entire page",
  global: "Global component",
};
for (const library of Object.keys(expressions))
  for (const scope of Object.keys(labels)) {
    test(library + " scoped " + scope, async (t) => {
      const text = source(library);
      const f = await fixture(t, text),
        scratch = await openPreview(t),
        studio = await openPreview(t);
      const start = text.indexOf('width="initial"') + 7,
        page = text.indexOf('pageWidth="initial"') + 11;
      const mount = ok(await f.session.componentMount(f.observation));
      const proof = ok(await f.session.cssInJsWidth(f.observation));
      const expected = {
        instance: ["b1"],
        page: ["b1", "b2", "b3"],
        global: ["b1", "b2", "b3", "r1", "r2"],
      };
      const profile = {
        component: mount.component,
        page: "Billing",
        definition: "Card",
        slot: "root",
        route: "/billing",
        selected: "b1",
        range: [768, 1024],
        revision: revision(text),
        library,
        probe: 336,
        members: {
          "/billing": ["b1", "b2", "b3", "other"],
          "/reports": ["r1", "r2", "other"],
        },
        componentUses: expected.global,
        pageUses: expected.page,
        overrides: [],
        unknown: [],
        slots: {
          instance: {
            expected: "initial",
            start,
            end: start + 7,
            owner: "Billing",
            prop: "width",
            caller: mount.caller,
          },
          page: {
            expected: "initial",
            start: page,
            end: page + 7,
            owner: "Billing",
            binding: "pageWidth",
          },
          global: proof.owner,
        },
      };
      const inspect = async () => {
        const current = await f.session.componentMount(f.observation);
        if (!current.ok)
          throw Object.assign(Error(current.error.message), current.error);
        return {
          ...f.observation.target.frame,
          ...current.value,
          style: ok(await f.session.cssInJsWidth(f.observation)),
          pageOwner: "Billing",
          slot: "root",
          theme: "base",
          conditions: ["md"],
        };
      };
      let observed,
        wrongTarget = scope === "global",
        cancelFirst = true;
      const render = async (input, disk) => {
        if (disk) assert.equal(await readFile(f.file, "utf8"), input);
        const result = await hydrate(scratch, input);
        if (disk && wrongTarget) {
          wrongTarget = false;
          result[0].items[0].id = "wrong-target";
        }
        if (disk) observed = result;
        return result;
      };
      const resolver = componentResolver({
        file: f.file,
        inspect,
        render,
        profile,
      });
      const engine = await scopedEdits({
        file: f.file,
        resolve: resolver,
        dependencies: [join(f.root, "index.html")],
        render,
        ask: async (review) => {
          assert.ok(
            review.choices.every((c) => !c.reason),
            JSON.stringify(review.choices),
          );
          const decision = studio.evaluate(askScope, review);
          if (cancelFirst) {
            cancelFirst = false;
            await studio
              .getByRole("button", { name: "Cancel", exact: true })
              .click({ timeout: 6000 });
            return decision;
          }
          await studio
            .getByRole("button", { name: labels[scope], exact: true })
            .click({ timeout: 6000 });
          if (scope !== "instance")
            await studio
              .getByText("Confirm " + labels[scope].toLowerCase(), {
                exact: true,
              })
              .click();
          return decision;
        },
      });
      if (scope === "page") {
        const missing = structuredClone(profile);
        delete missing.slots.page;
        const disabled = await componentResolver({
          file: f.file,
          inspect,
          render,
          profile: missing,
        })();
        assert.match(disabled.offers.page.reason, /No verified source/);
        assert.equal(disabled.offers.global.reason, undefined);
      }
      assert.equal(await engine.begin(), null);
      assert.deepEqual(engine.counts(), [0, 0]);
      assert.equal(await readFile(f.file, "utf8"), text);
      const handle = await engine.begin();
      const after = engine.update(handle, 1, 336);
      const target = profile.slots[scope];
      assert.equal(
        after,
        text.slice(0, target.start) + "336px" + text.slice(target.end),
      );
      const receipt = await engine.commit(handle, 1);
      if (scope === "global") {
        assert.equal(receipt.state, "saved-unverified");
        assert.equal(await readFile(f.file, "utf8"), after);
        assert.deepEqual(engine.counts(), [1, 0]);
        await assert.rejects(engine.undo(), { code: "BUSY" });
        assert.equal(
          (await engine.verifyAgain(receipt.receipt.transaction)).state,
          "verified",
        );
      } else assert.equal(receipt.state, "verified");
      const changed = observed
        .filter((s) => s.width === 900)
        .flatMap((s) =>
          s.items.filter((i) => i.width === 336).map((i) => i.id),
        );
      assert.deepEqual(changed, expected[scope]);
      assert.deepEqual(engine.counts(), [1, 0]);
      console.log(library, scope, changed, target.start, target.end);
      assert.equal((await engine.undo()).state, "verified");
      assert.equal(await readFile(f.file, "utf8"), text);
      assert.equal((await engine.redo()).state, "verified");
      assert.equal(await readFile(f.file, "utf8"), after);
      await writeFile(f.file, after + "\n");
      await assert.rejects(engine.undo(), { code: "HISTORY_CONFLICT" });
      assert.deepEqual(engine.counts(), [1, 0]);
      assert.equal(await readFile(f.file, "utf8"), after + "\n");
      assert.equal(await readFile(join(f.root, "index.html"), "utf8"), html);
      assert.deepEqual(f.errors, []);
    });
  }

for (const library of Object.keys(expressions)) {
  test(
    library + " rejects ambiguous live evidence without poisoning fresh picks",
    async (t) => {
      const text = source(library);
      const f = await fixture(t, text);
      const defects = [];
      for (const mutation of [
        "cache",
        "duplicate id",
        "unrelated consumer",
        "duplicate rule",
        "inline",
        "shadowed token",
        "sheet media",
      ]) {
        await f.page.evaluate((m) => {
          const sheet = document.querySelector(
            "style[data-styled],style[data-emotion]",
          );
          const card = document.getElementById("b1");
          const other = document.getElementById("other");
          if (m === "cache") {
            const attr = sheet.hasAttribute("data-emotion")
              ? "data-emotion"
              : "data-styled-version";
            for (const el of document.querySelectorAll("style[" + attr + "]"))
              el.setAttribute(attr, "unexpected");
          }
          if (m === "duplicate id") document.getElementById("b2").id = card.id;
          if (m === "unrelated consumer") other.className = card.className;
          if (m === "duplicate rule")
            sheet.sheet.insertRule(sheet.sheet.cssRules[0].cssText);
          if (m === "inline") card.style.inlineSize = "320px";
          if (m === "shadowed token")
            card.style.setProperty("--local", "320px");
          if (m === "sheet media") sheet.media = "screen";
        }, mutation);
        const r = await f.session.cssInJsWidth(await f.pick());
        if (r.error?.code !== "AMBIGUOUS_SOURCE") defects.push(mutation);
        await f.page.reload();
        await f.page.locator("#b1").waitFor();
        // A document reload invalidates the session, so reattach explicitly.
        await f.reattach();
        assert.equal(
          ok(await f.session.cssInJsWidth(await f.pick())).computed,
          "320px",
        );
      }
      assert.deepEqual(f.errors, []);
      assert.equal(await readFile(f.file, "utf8"), text);
      assert.deepEqual(defects, []);
    },
  );
}

if (process.env.QUIL_BENCH)
  for (const library of Object.keys(expressions))
    for (const count of [100, 1000, 10000]) {
      test(library + " benchmark " + count, async (t) => {
        const text = source(library, count);
        const f = await fixture(t, text);
        assert.equal(await f.page.locator("article").count(), count);
        const times = [];
        for (let i = 0; i < 20; i++) {
          const start = performance.now();
          const trace = ok(await f.session.cssInJsWidth(await f.pick()));
          times.push(performance.now() - start);
          assert.equal(trace.owner.start, text.indexOf("320px"));
          assert.equal(trace.consumers.length, count);
        }
        const frames = await f.page.evaluate(async () => {
          const node = document.querySelector("article"),
            times = [];
          for (let i = 0; i <= 60; i++) {
            const stamp = await new Promise((resolve) => {
              const timer = setTimeout(() => resolve(null), 1500);
              requestAnimationFrame((value) => {
                clearTimeout(timer);
                resolve(value);
              });
            });
            if (stamp === null) return [];
            times.push(stamp);
            node.style.width = 320 + (i % 10) + "px";
          }
          node.style.removeProperty("width");
          return times.slice(1).map((v, i) => v - times[i]);
        });
        const p95 = (a) =>
          !a.length
            ? null
            : Math.round(
                a.sort((x, y) => x - y)[Math.ceil(a.length * 0.95) - 1] * 10,
              ) / 10;
        const compile = performance.now();
        const built = await build({
          root: f.root,
          configFile: false,
          logLevel: "error",
          build: { write: false },
        });
        assert.ok(
          (built.output ?? built[0].output).some((chunk) => chunk.isEntry),
        );
        const start = performance.now();
        await f.page.reload();
        await f.page.locator("article").first().waitFor();
        await f.reattach();
        const verify = performance.now();
        assert.equal(
          ok(await f.session.cssInJsWidth(await f.pick())).consumers.length,
          count,
        );
        console.log(
          JSON.stringify({
            library,
            count,
            cold: Math.round(f.cold),
            indexMs: Math.round(f.indexMs),
            selectionP95: p95(times),
            frameP95: p95(frames),
            rssMiB: Math.round(process.memoryUsage().rss / 1048576),
            build: Math.round(start - compile),
            reload: Math.round(verify - start),
            verification: Math.round(performance.now() - verify),
          }),
        );
        assert.deepEqual(f.errors, []);
      });
    }

for (const library of Object.keys(expressions)) {
  const emotion = library === "@emotion/styled";
  test(
    library + " resolves a private token and rejects a runtime theme callback",
    async (t) => {
      const value = emotion
        ? "styled.article({width:size})"
        : "styled.article`width:${size};`";
      const dynamic = emotion
        ? 'styled.article(p=>({width:p.theme.size||"301px"}))'
        : 'styled.article`width:${p=>p.theme.size||"301px"};`';
      const text = source(library)
        .replace(
          "const Skin=",
          'const size="317px";const Unknown=' + dynamic + ";const Skin=",
        )
        .replace(expressions[library], value)
        .replace(
          '<article id="other">Other</article>',
          '<Unknown id="other">Other</Unknown>',
        );
      const f = await fixture(t, text);
      const unknown = ok(
        await f.session.select({
          x: 12,
          y: (await f.page.locator("#other").boundingBox()).y + 2,
        }),
      ).observation;
      assert.equal(
        (await f.session.cssInJsWidth(unknown)).error.code,
        "UNSUPPORTED",
      );
      const trace = ok(await f.session.cssInJsWidth(await f.pick()));
      assert.equal(trace.owner.start, text.indexOf("317px"));
      await f.page.locator("#b1").click();
      assert.equal(await f.page.locator("#b1").textContent(), "Balance 1");
      assert.deepEqual(f.errors, []);
    },
  );
  test(library + " traces a direct prop to its exact invocation", async (t) => {
    const value = emotion
      ? "styled.article(p=>({width:p.$size}))"
      : "styled.article`width:${p=>p.$size};`";
    const text = source(library)
      .replace(expressions[library], value)
      .replace('style={{"--local":p.width}}', "$size={p.width}")
      .replace('width="initial"', 'width="318px"');
    const f = await fixture(t, text);
    const trace = ok(await f.session.cssInJsWidth(f.observation));
    assert.equal(trace.owner.start, text.indexOf("318px"));
    assert.equal(trace.kind, "caller");
    assert.deepEqual(trace.consumers, ["b1"]);
    assert.deepEqual(f.errors, []);
  });
  test(
    library + " blocks an old target on remount and file drift",
    async (t) => {
      const text = source(library),
        f = await fixture(t, text);
      await f.page.evaluate(() => {
        const el = document.getElementById("b1");
        el.replaceWith(el.cloneNode(true));
      });
      assert.equal(
        (await f.session.cssInJsWidth(f.observation)).error.code,
        "STALE_TARGET",
      );
      const next = await f.pick();
      const proof = ok(await f.session.cssInJsWidth(next));
      const identity = {
        ...next.target.frame,
        instance: next.target.instance,
        component: "Card",
        caller: "Billing",
        slot: "root",
        route: "/billing",
        pageOwner: "Billing",
        theme: "base",
        conditions: ["md"],
        viewport: 900,
        selected: "b1",
      };
      const engine = await scopedEdits({
        file: f.file,
        dependencies: [],
        resolve: async () => {
          const result = await f.session.cssInJsWidth(next);
          if (!result.ok)
            throw Object.assign(Error(result.error.message), result.error);
          return {
            identity,
            range: [768, 1024],
            offers: {
              global: {
                ...proof.owner,
                scope: "global",
                syntax: "css-in-js",
                affected: proof.consumers,
              },
            },
          };
        },
        ask: async (review) => {
          await writeFile(f.file, text + "\n");
          return { scope: "global", command: review.command, confirmed: true };
        },
        render: () => assert.fail("stale approval reached render"),
      });
      await assert.rejects(engine.begin(), { code: "STALE_REVISION" });
      assert.deepEqual(engine.counts(), [0, 0]);
      assert.equal(
        (await f.session.cssInJsWidth(next)).error.code,
        "STALE_REVISION",
      );
      assert.equal(await readFile(f.file, "utf8"), text + "\n");
      assert.deepEqual(f.errors, []);
    },
  );
}

for (const library of Object.keys(expressions)) {
  test(
    library + " blocks an unverified compiler even when it preserves output",
    async (t) => {
      const text = source(library);
      const f = await fixture(t, text, [
        {
          name: "other-compiler",
          transform(code, id) {
            if (id.endsWith("/main.jsx"))
              return { code: code + "\n", map: null };
          },
        },
      ]);
      assert.equal(
        (await f.session.cssInJsWidth(f.observation)).error?.code,
        "UNSUPPORTED",
      );
      assert.equal(f.observation.computed.width, "320px");
      assert.deepEqual(f.errors, []);
    },
  );
  test(
    library +
      " equal declarations at different definitions never merge ownership",
    async (t) => {
      const text = source(library)
        .replace(
          "function Card",
          "const Other=" + expressions[library] + ";function Card",
        )
        .replace(
          '<article id="other">Other</article>',
          '<Other id="other">Other</Other>',
        );
      const f = await fixture(t, text);
      const result = await f.session.cssInJsWidth(f.observation);
      const shared = await f.page.evaluate(
        () =>
          document.getElementById("other").className ===
          document.getElementById("b1").className,
      );
      if (shared) assert.equal(result.error.code, "AMBIGUOUS_SOURCE");
      else assert.deepEqual(ok(result).consumers, ["b1", "b2", "b3"]);
      assert.deepEqual(f.errors, []);
    },
  );
}

for (const library of Object.keys(expressions))
  test(
    library +
      " independently checks installed version and expires changed dependencies",
    async (t) => {
      const root = await mkdtemp(resolve(".test-injected-"));
      t.after(() => rm(root, { force: true, recursive: true }));
      const dir = join(root, "node_modules", library);
      await mkdir(dir, { recursive: true });
      const manifest = join(dir, "package.json");
      await writeFile(
        manifest,
        JSON.stringify({ name: library, version: "0.0.0" }),
      );
      const other = Object.keys(expressions).find((name) => name !== library);
      const text =
        source(library) +
        '\nimport alt from "' +
        other +
        '"; const Alternate=' +
        expressions[other].replace("styled.", "alt.") +
        ";const second=<Alternate/>";
      await writeFile(join(root, "main.jsx"), text);
      const project = openSources(root, ["main.jsx"], []);
      t.after(() => project.close());
      const index = styleIndex(project);
      index.configure(
        await resolveConfig({ root, configFile: false }, "serve"),
      );
      const fields = [
        ...index
          .collect(
            project.sources[0],
            parse(text, { sourceType: "module", plugins: ["jsx"] }),
          )
          .values(),
      ];
      assert.equal(fields.length, 2);
      assert.match(fields[0].issue, /Unsupported installed library/);
      assert.equal(fields[1].issue, undefined);
      assert.equal(fields[1].fields.length, 3);
      project.check();
      await writeFile(
        manifest,
        JSON.stringify({ name: library, version: "1.0.0" }),
      );
      assert.equal(
        (await attempt("project", project.check)).error.code,
        "STALE_REVISION",
      );
    },
  );

for (const library of Object.keys(expressions))
  test(
    library + " invalidates approval on a same-byte Vite hot update",
    async (t) => {
      const text = source(library);
      const { promise, resolve: seen } = Promise.withResolvers();
      const f = await fixture(
        t,
        text,
        [
          {
            name: "observe-update",
            handleHotUpdate({ file }) {
              if (file.endsWith("/main.jsx")) {
                seen();
                return [];
              }
            },
          },
        ],
        true,
      );
      const proof = ok(await f.session.cssInJsWidth(f.observation));
      const identity = {
        ...f.observation.target.frame,
        ...ok(await f.session.componentMount(f.observation)),
        slot: "root",
        pageOwner: "Billing",
        theme: "base",
        conditions: ["md"],
      };
      identity.caller = String(identity.caller);
      const engine = await scopedEdits({
        file: f.file,
        dependencies: [],
        resolve: async () => {
          const result = await f.session.cssInJsWidth(f.observation);
          if (!result.ok)
            throw Object.assign(Error(result.error.message), result.error);
          return {
            identity,
            range: [768, 1024],
            offers: {
              global: {
                ...proof.owner,
                scope: "global",
                syntax: "css-in-js",
                affected: proof.consumers,
              },
            },
          };
        },
        ask: async (review) => {
          const timer = AbortSignal.timeout(6000);
          await writeFile(f.file, text);
          await Promise.race([
            promise,
            new Promise((_, reject) =>
              timer.addEventListener(
                "abort",
                () => reject(Error("Missing hot update")),
                { once: true },
              ),
            ),
          ]);
          return { scope: "global", command: review.command, confirmed: true };
        },
        render: () => assert.fail("expired approval reached render"),
      });
      await assert.rejects(engine.begin(), { code: "STALE_REVISION" });
      assert.deepEqual(engine.counts(), [0, 0]);
      assert.equal(await readFile(f.file, "utf8"), text);
      assert.deepEqual(f.errors, []);
    },
  );

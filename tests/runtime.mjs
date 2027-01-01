import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { resolve, join } from "node:path";
import { createServer } from "vite";
import { chromium } from "playwright-core";

import { startLocal } from "../runtime/local.mjs";
import { hash } from "../src/engine/project/disk.ts";

import { fixture, studio, ok, fault, jsx, css } from "./live-support.mjs";
test("bind one consent to the exact manifest and reject unknown operations", async (t) => {
  let at = 0;
  const { run, review, id, pkg, write } = await fixture(t, { now: () => at });
  await assert.rejects(run("review", id, "other"), fault("UNSUPPORTED"));
  await assert.rejects(
    run("review", id, "dev", "extra"),
    fault("INVALID_INPUT"),
  );
  const expired = await review();
  at = 70000;
  await assert.rejects(
    run("launch", id, expired.grant),
    fault("TRUST_REQUIRED"),
  );
  const { grant } = await review();
  await write("package.json", pkg + " ");
  await assert.rejects(run("launch", id, grant), fault("TRUST_REQUIRED"));
  await write("package.json", pkg);
  await assert.rejects(run("launch", id, grant), fault("TRUST_REQUIRED"));
});
test("missing local Vite blocks review", async (t) => {
  const { review } = await fixture(t, { missing: true });
  await assert.rejects(review(), fault("RUNTIME_MISSING"));
});
test("attached Vite remains alive, reject wrong source and occupied port", async (t) => {
  const { root, id, run, write } = await fixture(t);
  const server = await createServer({
    root,
    server: { host: "127.0.0.1", port: 0 },
    logLevel: "silent",
  });
  t.after(() => server.close());
  await server.listen();
  const port = server.httpServer.address().port;
  const origin = "http://127.0.0.1:" + port;
  const other = await fixture(t, { port });
  await assert.rejects(other.launch(), fault("PORT_BUSY"));
  await other.write("main.jsx", "// different");
  await assert.rejects(
    other.run("attach", other.id, origin),
    fault("BRIDGE_UNAVAILABLE"),
  );
  for (const o of [
    "https://example.org",
    origin + "/",
    "http://localhost:3000",
    origin + "@evil.test",
  ])
    await assert.rejects(run("attach", id, o), fault("INVALID_INPUT"));
  const a = await run("attach", id, origin);
  assert.equal(a.owned, false);
  await run("stop", a.session);
  assert.equal((await fetch(origin)).ok, true);
});
test("owned server renders instrumented code, closes and revokes session", async (t) => {
  const { launch, run, id } = await fixture(t);
  for (let i = 0; i < 2; i++) {
    const a = await launch();
    assert.equal((await run("recover", id)).session, a.session);
    const html = await (await fetch(a.origin)).text();
    assert.ok(html.includes(a.session), html);
    const js = await (await fetch(a.origin + "/main.jsx")).text();
    assert.ok(js.includes("data-quil-site"), js.slice(0, 400));
    assert.equal(a.owned, true);
    await run("stop", a.session);
    await run("stop", a.session);
    await assert.rejects(fetch(a.origin));
    await assert.rejects(run("status", a.session), fault("STALE_TARGET"));
  }
});
test("live studio handles navigation, resizing, external edits, degraded builds, recovery and stop", async (t) => {
  const { root, write, pkg } = await fixture(t);
  const { page, click, live, frame, launch, errors } = await studio(t, root);
  await launch();
  const article = frame.locator("article");
  await frame.getByText("Hello Quil").waitFor();
  await click("390");
  assert.equal(
    await article.evaluate((el) => el.ownerDocument.defaultView.innerWidth),
    390,
  );
  await click("/empty");
  await page.waitForFunction(() =>
    document.querySelector(".runtime iframe").src.endsWith("/empty"),
  );
  await article.waitFor();
  await article.evaluate((el) =>
    el.ownerDocument.defaultView.history.pushState({}, "", "/invoice/22"),
  );
  await page.waitForFunction(
    () => document.querySelector(".runtime form input").value === "/invoice/22",
  );
  const input = page.getByLabel("Local route");
  await input.fill("//example.org");
  await click("Go");
  await live.getByText(/Use a local path/).waitFor();
  await input.fill("/checkout");
  await click("Go");
  await article.waitFor();
  await write("new.jsx", "export const NewPanel=()=> <div>new</div>");
  await live.getByText(/1 component candidates/).waitFor();
  await write("app.css", "article { width: 263px; }");

  await article.evaluate(
    (el) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => reject(Error("CSS did not refresh")),
          5000,
        );
        function check() {
          if (el.offsetWidth === 263) {
            clearTimeout(timer);
            resolve(true);
          } else requestAnimationFrame(check);
        }
        check();
      }),
  );
  await write("main.jsx", "export default <");
  await live.getByRole("status").filter({ hasText: /^Unavailable$/ }).waitFor();
  await write("main.jsx", jsx.replace("Hello Quil", "Restored"));
  await frame.getByText("Restored").waitFor();
  await live.getByText("Live", { exact: true }).waitFor();
  let attempts = 0;
  await page.route("**/rpc", (route) => {
    if (route.request().postDataJSON()[0] === "stop" && ++attempts === 1)
      return route.fulfill({
        json: {
          ok: false,
          error: {
            module: "runtime",
            code: "BUSY",
            retryable: true,
            message: "An operation is in progress.",
            nextAction: "Try again.",
          },
        },
      });
    return route.continue();
  });
  await click("Stop preview");
  await page.getByRole("dialog", { name: "Project discovery" }).waitFor();
  assert.ok(attempts >= 2 && attempts <= 5);
  assert.equal(await readFile(join(root, "package.json"), "utf8"), pkg);
  assert.deepEqual(errors, []);
});

test("Vite recovery needs both a live frame and a fresh catalog after a rejected scan", async (t) => {
  const { root, write } = await fixture(t);
  const { page, frame, live, launch, click } = await studio(t, root);
  await launch();
  const status = (text) => live.getByRole("status").filter({ hasText: text });
  const edit = live.getByRole("button", { name: "Edit", exact: true });
  let scans = 0;
  let refusal = "STALE_REVISION";
  await page.route("**/rpc", (route) => {
    if (route.request().postDataJSON()[0] !== "rescan") return route.continue();
    scans++;
    if (!refusal) return route.continue();
    return route.fulfill({
      json: {
        ok: false,
        error: {
          module: "project",
          code: refusal,
          retryable: refusal !== "OUTSIDE_ROOT",
          message: "Scan refused " + refusal,
          nextAction: "Rescan.",
        },
      },
    });
  });

  // Fail the real Vite build and the catalog read independently.
  await write("main.jsx", "export default <");
  await live.getByText(/Scan refused STALE_REVISION/).waitFor();
  await frame.getByText("Hello Quil").waitFor({ state: "hidden" });
  const restored = jsx.replace("Hello Quil", "Restored");
  refusal = "BUSY";
  await write("main.jsx", restored);
  await frame.getByText("Restored").waitFor();
  await live.getByText(/Scan refused BUSY/).waitFor();
  await status(/^Unavailable$/).waitFor();
  assert.ok(await edit.isDisabled());

  // No further disk change or refresh should be needed.
  refusal = "";
  await status(/^Live$/).waitFor();
  await live.getByText("Catalog may be stale").waitFor({ state: "hidden" });
  assert.ok(await edit.isEnabled());
  assert.equal(await readFile(join(root, "main.jsx"), "utf8"), restored);

  // One stale notification gets a bounded budget. A new source change
  // must wake the scan even if the stale flag never went back to false.
  const prior = scans;
  refusal = "STALE_REVISION";
  await write("another.jsx", "export const Another = () => <nav/>");
  await live.getByText(/Scan refused STALE_REVISION/).waitFor();
  await page.waitForTimeout(4600);
  assert.equal(scans - prior, 4);
  assert.ok(await edit.isDisabled());
  refusal = "";
  await write("another.jsx", "export const Another = () => <header/>");
  await status(/^Live$/).waitFor();
  await live.getByText("Catalog may be stale").waitFor({ state: "hidden" });

  // An authorization failure must remain visible until an explicit rescan.
  refusal = "OUTSIDE_ROOT";
  await write("more.jsx", "export const More = () => <aside/>");
  await live.getByText(/Scan refused OUTSIDE_ROOT/).waitFor();
  const stoppedAt = scans;
  await page.waitForTimeout(750);
  assert.equal(scans, stoppedAt);
  assert.ok(await edit.isDisabled());
  refusal = "";
  await click("Rescan project");
  await status(/^Live$/).waitFor();
});

test("draft sequence, late clear, CSS receipt proof, stale frame and crash", async (t) => {
  const { root, registry, id } = await fixture(t);
  const runtime = await startLocal(root, { registry });
  t.after(() => runtime.stop());
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  });
  t.after(() => browser.close());
  const p = await browser.newPage();
  p.setDefaultTimeout(6000);
  await p.goto(runtime.url);
  const { build } = await import("esbuild");
  const js = await build({
    entryPoints: ["src/engine/runtime/frame.ts"],
    format: "iife",
    globalName: "FrameTest",
    bundle: true,
    write: false,
  });
  await p.addScriptTag({ content: js.outputFiles[0].text });
  await p.evaluate(async () => {
    const api = window.quilProjects,
      rt = api.runtime;
    const [candidate] = (await api.choose()).value;
    const id = candidate.id;
    await api.select(id, "npm");
    const review = (await rt.review(id, "dev")).value;
    const server = (window.server = (await rt.launch(id, review.grant)).value);
    const iframe = document.createElement("iframe");
    iframe.title = "evidence";
    iframe.style.cssText =
      "position:fixed;left:0;top:0;z-index:50;width:600px;height:460px";
    iframe.src = server.origin;
    iframe.onload = () => {
      window.bridge = FrameTest.connectFrame(
        server,
        iframe.contentWindow,
        (v) => (window.view = v),
      );
    };
    document.body.appendChild(iframe);
  });
  await p.waitForFunction(() => window.view?.state === "live");
  const article = p.frameLocator('iframe[title="evidence"]').locator("article");
  const file = registry
    .lease(await p.evaluate(() => window.server.project))
    .resolve("app.css").file;
  const instance = await article.getAttribute("data-quil-site");

  const result = await p.evaluate(
    async ({ instance, file, revision }) => {
      const { bridge, server } = window;
      const frame = (await bridge.current(server.session)).value;
      const send = async (command, sequence, px) =>
        bridge.preview({
          target: { frame, instance },
          command,
          sequence,
          change: { property: "width", px },
        });
      const order = [];
      for (const n of [3, 1, 2]) order.push((await send("a", n, 200 + n)).ok);
      window.prove = (revision) =>
        bridge.awaitRender(
          server.session,
          {
            project: server.project,
            command: "b",
            transaction: "test-tx",
            before: { file, revision: "prior" },
            after: { file, revision },
          },
          450,
        );
      return order;
    },
    { instance, file, revision: hash(css) },
  );
  assert.deepEqual(result, [true, false, false]);

  assert.equal(await article.evaluate((el) => el.offsetWidth), 203);
  assert.equal(
    await p.evaluate(async (instance) => {
      const { bridge, server } = window;
      const frame = (await bridge.current(server.session)).value;
      await bridge.clearPreview("a");
      await bridge.preview({
        target: { frame, instance },
        command: "b",
        sequence: 1,
        change: { property: "width", px: 222 },
      });
      return (await bridge.clearPreview("a")).ok;
    }, instance),
    false,
  );

  assert.equal(await article.evaluate((el) => el.offsetWidth), 222);
  const expected = hash(css);
  const proof = await p.evaluate((rev) => window.prove(rev), expected);
  assert.deepEqual(ok(proof).applied, { file, revision: expected });
  assert.equal(await article.evaluate((el) => el.offsetWidth), 200);
  const wrong = await p.evaluate((rev) => window.prove(rev), hash("unapplied"));
  assert.equal(wrong.error.code, "TIMEOUT");
  const stale = await p.evaluate(async () => {
    const pending = window.prove("another");
    window.bridge.invalidate();
    return pending;
  });
  assert.equal(stale.error.code, "STALE_TARGET");
  const next = "article { width: 319px; }";
  await writeFile(join(root, "app.css"), next);
  await article.evaluate(
    (el) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => reject(Error("Stylesheet was not replaced")),
          5000,
        );
        function check() {
          if (el.offsetWidth === 319) {
            clearTimeout(timer);
            resolve(true);
          } else requestAnimationFrame(check);
        }
        check();
      }),
  );
  const applied = ok(
    await p.evaluate((rev) => window.prove(rev), hash(next)),
  ).applied;
  console.log("expected revision", hash(next), "observed", applied.revision);
  assert.deepEqual(applied, { file, revision: hash(next) });
  const lost = await p.evaluate(async () => {
    const pending = window.prove("missing");
    document.querySelector('iframe[title="evidence"]').remove();
    return pending;
  });
  assert.equal(lost.error.code, "TIMEOUT");
  assert.equal(await readFile(join(root, "app.css"), "utf8"), next);
});

test("startup timeout cleans ownership and returns a runtime diagnostic", async (t) => {
  const { launch, host } = await fixture(t, { timeout: 1 });
  await assert.rejects(launch(), fault("TIMEOUT"));
  assert.equal(host.running, false);
});

test("crashed child does not own the next session, old responses expire", async (t) => {
  const { write, run, id, registry, launch } = await fixture(t);
  await write(
    "vite.config.mjs",
    'export default {plugins:[{name:"controlled-exit",configureServer(server){server.httpServer.once("listening",()=>setTimeout(()=>process.exit(7),250))}}]}',
  );
  ok(await registry.port.rescan(id));
  const first = await launch();
  const start = Date.now();
  while ((await run("status", first.session)).phase !== "failed") {
    assert.ok(Date.now() - start < 3000);
    await new Promise((r) => setTimeout(r, 50));
  }
  console.log("exit detected ms", Date.now() - start);
  await run("stop", first.session);
  await write("vite.config.mjs", "export default {}");
  ok(await registry.port.rescan(id));
  const next = await launch();
  assert.notEqual(next.session, first.session);
  await assert.rejects(run("stop", first.session), fault("STALE_TARGET"));
  assert.equal((await fetch(next.origin)).ok, true);
  await run("stop", next.session);
});
test("port handshake rejects stale and malformed evidence without trusting ambient messages", async () => {
  const { connectFrame, localRoute } =
    await import("../src/engine/runtime/frame.ts");
  const server = {
    project: "p",
    session: "s",
    owned: true,
    origin: "http://127.0.0.1:4567",
  };
  let channel,
    challenge,
    seen = 0;
  const bridge = connectFrame(
    server,
    {
      postMessage(data, origin, [port]) {
        assert.equal(origin, server.origin);
        channel = port;
        challenge = data.challenge;
      },
    },
    () => seen++,
  );
  try {
    const hello = {
      kind: "hello",
      challenge,
      session: "s",
      project: "p",
      doc: "d",
    };
    const state = {
      kind: "state",
      doc: "d",
      route: "/",
      state: "live",
      moving: false,
      scenarios: [],
    };
    for (const change of [
      { challenge: "wrong" },
      { session: "old" },
      { project: "other" },
      { doc: null },
    ]) {
      channel.postMessage({ ...hello, ...change });
      channel.postMessage(state);
    }
    channel.postMessage(hello);
    channel.postMessage({ ...state, route: "//evil" });
    channel.postMessage({ ...state, doc: "old" });
    channel.postMessage({ ...state, scenarios: [{}] });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(seen, 0);
    assert.equal((await bridge.current("s")).ok, false);
    channel.postMessage(state);
    await new Promise((r) => setTimeout(r, 30));
    const old = ok(await bridge.current("s"));
    bridge.invalidate();
    assert.equal(
      (
        await bridge.preview({
          target: { frame: old },
          command: "late",
          sequence: 3,
        })
      ).error.code,
      "STALE_TARGET",
    );
    for (const path of [
      "//example.com",
      "/\\evil",
      "/../",
      "/%2e%2e",
      "javascript:void(0)",
    ])
      assert.equal(localRoute(path), false);
  } finally {
    bridge.dispose();
    channel.close();
  }
});

test("agent registers an instrumented external Vite and proves loaded revisions and mounted widths", async (t) => {
  const { root, write } = await fixture(t);
  const main = `import React from "react";
 import {createRoot} from "react-dom/client";
 import styled from "styled-components";
 import emotion from "@emotion/styled";
 import style from "./card.module.css";
 import "./app.css";
 const S=styled.article\`width: 257px;\`;
 const E=emotion.article({width:"256px"});
 function Card({size}){return <article style={{width:size}}>prop</article>}
 createRoot(document.getElementById("root")).render(<>
 <article className={style.card}>module</article>
 <article className="token">variable</article>
 <article className="w-[254px]">utility</article>
 <article style={{width:255}}>inline</article>
 <E>emotion</E><S>styled</S><Card size={258}/>
 </>);`;
  const moduleCSS = ".card{width:252px}";
  const appCSS =
    '@import "tailwindcss" source(none); @source inline("w-[254px]"); .token{--size:253px;width:var(--size)}';
  await write("main.jsx", main);
  await write("app.css", appCSS);
  await write("card.module.css", moduleCSS);
  const runtime = await startLocal(root);
  t.after(() => runtime.stop());
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  });
  t.after(() => browser.close());
  const p = await browser.newPage();
  p.setDefaultTimeout(12000);
  await p.goto(runtime.url);
  await p.evaluate(async () => {
    const api = window.quilProjects;
    const [{ id }] = (await api.choose()).value;
    await api.select(id, "npm");
  });
  const { project } = await runtime.agent("connect");
  const { options, files } = await runtime.agent("get_context");
  const { quilVite } = await import("../runtime/vite-bridge.mjs");
  const tw = (await import("@tailwindcss/vite")).default;
  const server = await createServer({
    root,
    plugins: [quilVite(options), tw()],
    server: { host: "127.0.0.1", port: 0 },
    logLevel: "silent",
  });
  t.after(() => server.close());
  await server.listen();
  const origin = "http://127.0.0.1:" + server.httpServer.address().port;
  const foreign = await fixture(t);
  await foreign.write("main.jsx", main);
  ok(await foreign.registry.port.rescan(foreign.id));
  await assert.rejects(
    foreign.run("attach", foreign.id, origin),
    fault("BRIDGE_UNAVAILABLE"),
  );
  const a = await runtime.agent("register_runtime", { origin });
  assert.equal(a.owned, false);
  assert.equal(a.instrumented, true);
  const { build } = await import("esbuild");
  const js = await build({
    entryPoints: ["src/engine/runtime/frame.ts"],
    format: "iife",
    globalName: "FrameTest",
    bundle: true,
    write: false,
  });
  await p.addScriptTag({ content: js.outputFiles[0].text });
  p.on("pageerror", (e) => console.log(e.message));
  await p.evaluate(async (project) => {
    const s = (await window.quilProjects.runtime.recover(project)).value;
    const iframe = document.createElement("iframe");
    iframe.src = s.origin;
    iframe.style.cssText = "position:fixed;top:0;left:0;z-index:500";
    iframe.width = "800";
    iframe.height = "600";
    iframe.onload = () => {
      window.bridge = FrameTest.connectFrame(
        s,
        iframe.contentWindow,
        (v) => (window.view = v),
      );
    };
    document.body.appendChild(iframe);
    window.check = async (after, appearance, ms) =>
      window.bridge.awaitRender(
        s.session,
        {
          project,
          command: crypto.randomUUID(),
          transaction: crypto.randomUUID(),
          before: { file: after.file, revision: "old" },
          after,
          appearance,
        },
        ms,
      );
  }, project);
  await p.waitForFunction(() => window.view?.state === "live");
  const f = p.frames().find((f) => f.url().startsWith(origin));
  const rows = await f.locator("article").evaluateAll((nodes) =>
    nodes.map((el) => ({
      instance: el.dataset.quilSite,
      width: el.offsetWidth,
      className: [...el.classList].at(-1),
    })),
  );
  assert.deepEqual(
    rows.map((r) => r.width),
    [252, 253, 254, 255, 256, 257, 258],
  );
  const check = (i, overrides = {}, ms = 650) =>
    p.evaluate(
      (args) => window.check(...args),
      [
        files.find(
          (x) =>
            x.path ===
            (i === 0 ? "card.module.css" : i === 1 ? "app.css" : "main.jsx"),
        ),
        { ...rows[i], ...overrides },
        ms,
      ],
    );
  for (const [i, row] of rows.entries()) {
    assert.ok(row.instance, JSON.stringify(row));
    const result = await check(
      i,
      i === 1
        ? { variable: "--size" }
        : i === 3 || i === 6
          ? { inline: true }
          : {},
    );
    assert.ok(
      result.ok,
      JSON.stringify({
        i,
        result,
        entries: await f.evaluate(() =>
          [...(globalThis.__quilLoaded ?? [])].map(([k, v]) => [
            k,
            v.revision,
            v.style?.dataset.viteDevId,
          ]),
        ),
      }),
    );
  }
  for (const mismatch of [
    { width: 333 },
    { className: "dropped" },
    { peers: [{ instance: rows[3].instance, width: 777 }] },
    { variable: "--missing" },
  ])
    assert.equal((await check(0, mismatch, 250)).ok, false);
  await f
    .locator("article")
    .first()
    .evaluate((el) => el.style.setProperty("width", "277px", "important"));
  assert.equal((await check(0, {}, 300)).ok, false);
  await f
    .locator("article")
    .first()
    .evaluate((el) => el.style.setProperty("width", "252px", "important"));
  assert.equal((await check(0, {}, 300)).ok, false);
  await f
    .locator("article")
    .first()
    .evaluate((el) => el.style.removeProperty("width"));
  assert.ok((await check(0)).ok);
  await f
    .locator("article")
    .first()
    .evaluate((el) => el.after(el.cloneNode(true)));
  assert.equal((await check(0, {}, 300)).ok, false);
  await p.evaluate(
    (session) => window.quilProjects.runtime.stop(session),
    a.session,
  );
  assert.ok((await fetch(origin)).ok);
});

test("cooperative promotion reaches a paired browser, verification requires fresh matching evidence", async (t) => {
  const { root } = await fixture(t);
  const state = await mkdtemp(resolve(".test-log-"));
  t.after(() => rm(state, { recursive: true, force: true }));
  const runtime = await startLocal(root, { writes: true, state });
  t.after(() => runtime.stop());
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.goto(runtime.url);
  for (const name of [
    "Open project",
    "Inspect npm",
    "Review dev",
    "Approve and start",
  ])
    await page.getByRole("button", { name, exact: true }).click();
  await page.getByText("Live", { exact: true }).waitFor();
  const article = page
    .frameLocator('iframe[title="Imported application"]')
    .locator("article");
  const instance = await article.getAttribute("data-quil-site");
  const call = async (tool, args = {}) => {
    for (let i = 0; i < 50; i++) {
      try {
        return await runtime.agent(tool, args);
      } catch (e) {
        if (
          !["BUSY", "STALE_REVISION"].includes(e.reason ?? e.fault?.code) ||
          tool === "submit_patch"
        )
          throw e;
      }
      await new Promise((r) => setTimeout(r, 100));
    }
    throw Error("Workspace failed to refresh " + tool);
  };
  await call("connect");
  const { change } = await call("begin_change", {
    path: "app.css",
    revision: hash(css),
  });
  const saved = await call("submit_patch", {
    change,
    content: "article{width:321px}",
  });
  assert.equal(saved.render, "unverified");
  await article.evaluate(
    (el) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error("HMR failed")), 4500);
        function tick() {
          if (el.offsetWidth === 321) {
            clearTimeout(timer);
            resolve();
          } else requestAnimationFrame(tick);
        }
        tick();
      }),
  );
  async function verify(width) {
    const queued = await call("verify", {
      change,
      appearance: { instance, width },
    });
    assert.equal(queued.result, "pending");
    for (let i = 0; i < 30; i++) {
      await new Promise((r) => setTimeout(r, 200));
      const proof = await call("verify", { change });
      if (proof.result !== "pending") return proof;
    }
    throw Error("unanswered probe");
  }
  assert.equal((await verify(321)).exact, true);
  assert.equal((await verify(322)).result, "unverified");
});

test("Vite launch options are allowlisted, explicit and never evaluated", async (t) => {
  const { viteLaunch } = await import("../runtime/launch.mjs");
  assert.deepEqual(
    viteLaunch(
      "vite serve --port=4200 --mode stage --host 127.0.0.1 --strictPort",
    ),
    { port: 4200, mode: "stage" },
  );
  for (const script of [
    "vite --host",
    "vite --host=0.0.0.0",
    "vite --port 65536",
    "vite --port 80",
    "vite --mode local",
    "vite --mode ../prod",
    "vite --open",
    "vite --port 4200 --port 4201",
    "vite && echo bad",
    "vite;exit",
    "vite dev\nexit",
    "vite --strictPort=false",
    "vite --config ./other",
  ]) {
    assert.equal(viteLaunch(script), undefined, script);
  }
  const { write, launch, registry, id } = await fixture(t, {
    dev: "vite --mode staging --host=127.0.0.1 --strictPort",
  });
  await write(
    "vite.config.mjs",
    'export default ({mode})=>{if(mode!=="staging")throw Error("mode");return {}}',
  );
  ok(await registry.port.rescan(id));
  assert.equal((await launch()).instrumented, true);
});

for (const crash of [false, true])
  test(
    "owned Vite descendant exits after " + (crash ? "crash" : "stop"),
    { timeout: 30000 },
    async (t) => {
      const { launch, id, registry, write, root, run } = await fixture(t);
      await write(
        "vite.config.mjs",
        `
 import {spawn} from "node:child_process";
 import {writeFileSync} from "node:fs";
 export default {plugins:[{name:"spawn-worker",configureServer(server){
   const worker=spawn(process.execPath,["-e","setTimeout(()=>{},45000)"],{stdio:"ignore"});
   writeFileSync(".quil-child.json",String(worker.pid));
   if(${crash})server.httpServer.once("listening",()=>setTimeout(()=>process.exit(1),800));
 }}]}`,
      );
      ok(await registry.port.rescan(id));
      const app = await launch();
      const pid = Number(
        await readFile(join(root, ".quil-child.json"), "utf8"),
      );
      assert.ok(pid > 0);
      process.kill(pid, 0);
      if (crash) {
        const until = Date.now() + 6000;
        while ((await run("status", app.session)).phase !== "failed") {
          assert.ok(Date.now() < until);
          await new Promise((resolve) => setTimeout(resolve, 50));
        }
      } else await run("stop", app.session);
      for (let i = 0; i < 80; i++) {
        try {
          process.kill(pid, 0);
        } catch (error) {
          assert.equal(error.code, "ESRCH");
          return;
        }
        if (process.platform === "linux") {
          const stat = await readFile("/proc/" + pid + "/stat", "utf8").catch(
            () => "",
          );
          if (stat.includes(") Z ")) return;
        }
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      assert.fail("Vite worker is still running");
    },
  );

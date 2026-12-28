import { quilVite } from "../runtime/vite-bridge.mjs";
// Use the source snapshots in M02-Verification.md. Never run their install scripts.
import { test } from "node:test";
import { chromium } from "playwright-core";
import { resolve, join } from "node:path";
import {
  mkdtemp,
  writeFile,
  symlink,
  rm,
  cp,
  readFile,
} from "node:fs/promises";
import { startLocal } from "../runtime/local.mjs";
import { createServer } from "vite";
import assert from "node:assert/strict";
for (const [folder, title, ext] of [
  [3, "CryptoLens", "tsx"],
  [4, "React + Typescript TODOs", "tsx"],
  [5, "Get started", "jsx"],
  [6, "TodoMatic", "jsx"],
  [7, "Almaty, Kazakhstan", "jsx"],
]) {
  test("external application source " + title, async (t) => {
    const root = await mkdtemp(resolve(".test-live-sample-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    await cp(
      resolve(process.env.QUIL_SAMPLES, String(folder), "src"),
      join(root, "src"),
      { recursive: true },
    );
    const write = (file, data) => writeFile(join(root, file), data);
    await symlink(resolve("node_modules"), join(root, "node_modules"), "dir");
    await write(
      "package.json",
      JSON.stringify({
        name: "sample",
        packageManager: "npm@11",
        type: "module",
        scripts: { dev: "vite" },
        dependencies: {
          react: "*",
          "react-dom": "*",
          vite: "*",
          "styled-components": "*",
        },
      }),
    );
    await write(
      "index.html",
      '<div id="root"></div><script type="module" src="/src/main.' +
        ext +
        '"></script>',
    );
    await write(
      "vite.config.mjs",
      'export default {resolve:{alias:{"@":' +
        JSON.stringify(join(root, "src")) +
        '}},oxc:{jsx:{runtime:"automatic"}}}',
    );
    const runtime = await startLocal(root);
    t.after(() => runtime.stop());
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    });
    t.after(() => browser.close());
    const p = await browser.newPage();
    await p.route("**/*", (r) =>
      new URL(r.request().url()).hostname === "127.0.0.1"
        ? r.continue()
        : r.abort(),
    );
    p.setDefaultTimeout(10000);
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    let ready, changedAt, notification;
    p.on("response", async (response) => {
      if (!response.url().endsWith("/rpc")) return;
      const action = response.request().postDataJSON()?.[0];
      if (action === "launch") ready = Date.now();
      if (action === "changes" && changedAt && !notification) {
        const packet = await response.json().catch(() => null);
        if (packet?.project) notification = Date.now() - changedAt;
      }
    });
    await p.goto(runtime.url);
    await click("Open project");
    await click("Inspect npm");
    await click("Review dev");
    const started = Date.now();
    await click("Approve and start");
    const live = p.getByRole("dialog", { name: "Application preview" });
    await live.waitFor();
    assert.ok(ready);
    console.log(title, "ready response to studio frame ms", Date.now() - ready);
    await live.getByText("Live", { exact: true }).waitFor();
    const frame = p.frameLocator('iframe[title="Imported application"]');
    const heading = frame.locator(folder === 7 ? "h2" : "h1");
    await heading
      .getByText(title)
      .or(frame.getByRole("heading", { name: title, exact: true }))
      .first()
      .waitFor();
    console.log(title, "approved to rendered", Date.now() - started);
    const inspectHeading = async () => {
      await live.getByRole("button", { name: "Edit", exact: true }).click();
      await live
        .getByRole("button", { name: "Interact", exact: true })
        .waitFor();
      await heading.first().click();
      await live.locator(".inspect-outline").waitFor();
      const selected = await runtime.agent("get_selection");
      assert.ok(selected?.bounds.width > 0);
      assert.equal(selected.tag, folder === 7 ? "h2" : "h1");
      await live.getByRole("button", { name: "Interact", exact: true }).click();
    };
    await runtime.agent("connect");
    await inspectHeading();
    const css = join(root, "src/index.css"),
      before = await readFile(css, "utf8");
    const changed = (changedAt = Date.now());
    await writeFile(
      css,
      before + "\nh1,h2 {outline: 7px solid red !important}",
    );
    await heading.evaluate(
      (el) =>
        new Promise((done, fail) => {
          const timeout = setTimeout(() => fail(Error("HMR timeout")), 5000);
          function poll() {
            if (getComputedStyle(el).outlineWidth === "7px") {
              clearTimeout(timeout);
              done(true);
            } else requestAnimationFrame(poll);
          }
          poll();
        }),
    );
    console.log(title, "CSS write to visible", Date.now() - changed);
    const limit = Date.now() + 3000;
    while (!notification && Date.now() < limit)
      await new Promise((r) => setTimeout(r, 20));
    assert.ok(notification);
    console.log(title, "notification ms", notification);
    await click("Stop preview");

    const server = await createServer({
      root,
      logLevel: "silent",
      server: { host: "127.0.0.1", port: 0 },
    });
    t.after(() => server.close());
    await server.listen();
    const origin = "http://127.0.0.1:" + server.httpServer.address().port;
    await click("Rescan");
    await p.getByLabel("Server origin").fill(origin);
    const startAttach = Date.now();
    await click("Attach server");
    await live.waitFor();
    assert.equal(
      await live.getByRole("button", { name: "Edit", exact: true }).count(),
      0,
    );
    await assert.rejects(
      runtime.agent("get_selection"),
      (e) => e.reason === "UNSUPPORTED",
    );
    console.log(title, "attachment", Date.now() - startAttach);
    await frame.getByRole("heading", { name: title, exact: true }).waitFor();
    await click("Disconnect");
    assert.equal((await fetch(origin)).ok, true);
    if (folder === 4) {
      await click("Attach server");
      await live.waitFor();
      await server.close();
      await live
        .getByRole("status").filter({ hasText: /^Unavailable$/ })
        .waitFor({ timeout: 3000 });
      await click("Disconnect");
      await click("Review dev");
      await click("Approve and start");
      await live.getByText("Live", { exact: true }).waitFor();
      await frame.getByRole("heading", { name: title, exact: true }).waitFor();
      await click("Stop preview");
    }
    await live.waitFor({ state: "detached" });
    const { options } = await runtime.agent("get_context");
    const instrumented = await createServer({
      root,
      plugins: [quilVite(options)],
      server: { host: "127.0.0.1", port: 0 },
      logLevel: "silent",
    });
    t.after(() => instrumented.close());
    await instrumented.listen();
    const remote = "http://127.0.0.1:" + instrumented.httpServer.address().port;
    await runtime.agent("register_runtime", { origin: remote });
    await click("Open connected preview");
    await live.getByText("Live", { exact: true }).waitFor();
    await inspectHeading();
    await click("Disconnect");
    assert.ok((await fetch(remote)).ok);
    assert.deepEqual(errors, []);
  });
}

import { test } from "node:test";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { createServer } from "vite";
import { _electron } from "playwright-core";
import { projectController } from "../desktop/project.mjs";
import { createRegistry } from "../src/engine/project/registry.ts";
import { createMapper } from "../src/engine/mapping/index.ts";
import { openPreview } from "./preview.mjs";
import { ok, html } from "./shared-preview.mjs";
async function fixture(t) {
  const root = await mkdtemp(resolve(".test-picker-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(
    join(root, "package.json"),
    JSON.stringify({
      name: "billing",
      dependencies: { react: "19", vite: "8" },
      scripts: { dev: "exit 1" },
    }),
  );
  await writeFile(join(root, "yarn.lock"), "");
  await writeFile(join(root, "index.html"), html);
  await writeFile(
    join(root, "main.jsx"),
    'import React from "react"; import {createRoot} from "react-dom/client";function Card(){return <article>Original</article>}createRoot(document.getElementById("root")).render(<Card/>)',
  );
  return root;
}
test("M01.3 reject compromised sender, subframe and extra arguments before native picker", async (t) => {
  const root = await fixture(t);
  const url = "file:///studio",
    wc = { mainFrame: { url } },
    event = { sender: wc, senderFrame: wc.mainFrame };
  let called = 0;
  const desktop = projectController({
    win: { webContents: wc },
    url,
    dialog: {
      showOpenDialog() {
        called++;
        return { canceled: true };
      },
    },
  });
  for (const bad of [
    { ...event, sender: {} },
    { ...event, senderFrame: { url } },
    {},
  ])
    assert.equal(
      (await desktop.handle(bad, "choose")).error.code,
      "OUTSIDE_ROOT",
    );
  assert.equal(
    (await desktop.handle(event, "choose", root)).error.code,
    "INVALID_INPUT",
  );
  assert.equal(called, 0);
  assert.equal((await desktop.handle(event, "choose")).error.code, "CANCELLED");
  ok(await desktop.close());
  assert.equal(
    (await desktop.handle(event, "choose")).error.code,
    "OUTSIDE_ROOT",
  );
});
test("M01.3 Electron main, preload, studio selection and rescan with an injected native dialog result", async (t) => {
  const root = await fixture(t);
  const app = await _electron.launch({
    args: [
      ...(process.env.HEADLESS
        ? ["--ozone-platform=headless", "--disable-gpu"]
        : []),
      ".",
    ],
  });
  t.after(() => app.close());
  const p = await app.firstWindow();
  p.setDefaultTimeout(10000);
  await p.setViewportSize({ width: 1140, height: 760 });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [path],
    });
  }, root);
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await click("Open project");
  await click("Inspect yarn");
  await p.getByText(/1 file · 1 component/).waitFor();
  await writeFile(join(root, "extra.tsx"), "export const Extra=()=>null");
  await p.getByText(/Files changed/).waitFor();
  await click("Rescan");
  await p.getByText(/2 files · 2 component/).waitFor();
  assert.equal(
    await p
      .frameLocator("iframe")
      .locator("body")
      .evaluate(() => typeof window.quilProjects),
    "undefined",
  );
  await click("Close");
  assert.equal(await p.getByRole("dialog").count(), 0);
  assert.deepEqual(errors, []);
});
test("M01.10 attach a real Vite app, expire on external edit and remap from a new generation", async (t) => {
  const root = await fixture(t),
    r = createRegistry(),
    p = r.port;
  const [app] = ok(await p.discover(ok(await r.grant(root))));
  const c = ok(await p.selectWorkspace(app.id));
  const page = await openPreview(t);
  for (const text of ["Original", "Updated"]) {
    const lease = r.lease(c.id);
    const mapper = ok(
      await createMapper(root, ["main.jsx"], ["index.html"], { lease }),
    );
    const server = await createServer({
      root,
      configFile: false,
      cacheDir: join(root, "node_modules/.vite"),
      logLevel: "error",
      plugins: [mapper.plugin],
      server: { host: "127.0.0.1", port: 0, hmr: false },
    });
    try {
      await server.listen();
      const origin = new URL(server.resolvedUrls.local[0]).origin;
      await page.goto(origin);
      await page.getByText(text).waitFor({ timeout: 10000 });
      const session = ok(await mapper.attach(page, origin));
      const picked = ok(await session.select({ x: 12, y: 12 }));
      assert.equal(picked.observation.target.frame.project, c.id);
      assert.equal(
        mapper.sourceIdentity(picked.jsx.file).file,
        c.components[0].file,
      );
      if (text === "Original") {
        const file = join(root, "main.jsx");
        await writeFile(
          file,
          (await readFile(file, "utf8")).replace("Original", "Updated"),
        );
        assert.equal(
          (await session.select({ x: 12, y: 12 })).error.code,
          "STALE_REVISION",
        );
        ok(await p.rescan(c.id));
        assert.equal(lease.valid(), false);
      } else ok(await p.close(c.id));
    } finally {
      await server.close();
      await mapper.close();
    }
  }
});

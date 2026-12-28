// Accept only reviewed files from the pinned revisions in CSS-IN-JS.md.
// Never load external Vite configs, install scripts or server entry points.
import { test } from "node:test";
import { mkdir, readFile, writeFile, rm, mkdtemp } from "node:fs/promises";
import { dirname, join, resolve, basename } from "node:path";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { openPreview } from "./preview.mjs";
import { html, ok } from "./shared-preview.mjs";
import { createMapper } from "../src/engine/mapping/index.ts";
const examples = [
  {
    files: {
      "src/index.ts":
        "89e457aee7d7f3850795dac6978d986ecfdda4674df06e8be41588561a47406a",
      "src/components/card/index.ts":
        "5b01b4ca9607289f34f2a120ab067520664203b00671ede9e7d60b352f0ba5b2",
      "src/components/card/card.tsx":
        "2f9b22d31be4d2dfb3a55ec713bffcb93696589e082b6273631de100f57c3906",
    },
    imports: 'import {Card} from "./src/index.ts"',
    view: '<Card title="Balance" description="Account"/>',
    selector: "h2",
  },
  {
    files: {
      "src/components/Layout/Layout.module.css":
        "c945b5f61a53ac4199705cfe78107e1cbd6cde061137273fea9a4ac02cadc2c7",
      "src/styles/themes.css":
        "fd4ce5ef6081063a7c0cb549dc81a9a2ededb0e9241ca7f6cc1929688b2189d4",
    },
    imports: 'import "./themes.css";import styles from "./Layout.module.css"',
    view: "<span className={styles.logo}>Balance</span>",
    selector: "span",
  },
  {
    files: {
      "src/components/Todo_home/styled.js":
        "a13e47e12595202877ab769a3b7f550f3520b61c42de085b4c10acb6440ff7ad",
    },
    imports: 'import {Flex} from "./styled.js"',
    view: '<Flex gap="18px">Balance</Flex>',
    selector: "#root > div",
  },
];
for (const [i, example] of examples.entries())
  test("external source " + Object.keys(example.files)[0], async (t) => {
    const root = await mkdtemp(resolve(".test-injected-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    for (const [file, hash] of Object.entries(example.files)) {
      const src = await readFile(
        join(process.env.QUIL_SAMPLES, String(i), file),
      );
      assert.equal(createHash("sha256").update(src).digest("hex"), hash);
      const path = join(root, i === 0 ? file : basename(file));
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, src);
    }
    await writeFile(join(root, "index.html"), html);
    await writeFile(
      join(root, "main.jsx"),
      'import React from "react";import {createRoot} from "react-dom/client";' +
        example.imports +
        ';createRoot(document.getElementById("root")).render(' +
        example.view +
        ")",
    );
    const mapper = ok(
      await createMapper(
        root,
        ["main.jsx", ...(i === 0 ? ["src/components/card/card.tsx"] : [])],
        [
          "index.html",
          ...(i === 0 ? ["src/index.ts", "src/components/card/index.ts"] : []),
        ],
        { cssInJs: true },
      ),
    );
    // Isolate Vite's optimized dependencies across concurrently running fixtures.
    const server = await createServer({
      cacheDir: join(root, "node_modules", ".vite"),
      root,
      configFile: false,
      logLevel: "error",
      plugins: [mapper.plugin],
      server: { host: "127.0.0.1", port: 0, hmr: false },
    });
    t.after(async () => {
      await server.close();
      await mapper.close();
    });
    await server.listen();
    const page = await openPreview(t);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (response) => {
      if (response.status() >= 400)
        errors.push(response.status() + " " + response.url());
    });
    const origin = new URL(server.resolvedUrls.local[0]).origin;
    await page.goto(origin);
    const node = page.locator(example.selector);
    await node.waitFor({ timeout: 6000 });
    assert.equal(await node.textContent(), "Balance");
    if (i === 0)
      assert.match(await node.getAttribute("class"), /ui-text-red-700/);
    if (i === 1) {
      const color = () => node.evaluate((n) => getComputedStyle(n).color);
      const light = await color();
      await page.evaluate(
        () => (document.documentElement.dataset.theme = "dark"),
      );
      await page.waitForFunction(
        (c) => getComputedStyle(document.querySelector("span")).color !== c,
        light,
        { timeout: 3000 },
      );
    }
    if (i === 2)
      assert.equal(await node.evaluate((n) => getComputedStyle(n).gap), "18px");
    const { x, y } = await node.boundingBox();
    const session = ok(await mapper.attach(page, origin));
    const selected = ok(await session.select({ x: x + 2, y: y + 2 }));
    assert.equal(selected.observation.text, "Balance");
    if (i === 0)
      assert.equal(selected.jsx.file, "src/components/card/card.tsx");
    assert.equal(
      (await session.cssInJsWidth(selected.observation)).error.code,
      "UNSUPPORTED",
    );
    assert.deepEqual(errors, []);
  });

import projects from "./fixtures/injected-projects.json" with { type: "json" };
for (const [i, files] of projects.entries())
  test("application " + ["CryptoLens", "TodoMVC"][i], async (t) => {
    const root = await mkdtemp(resolve(".test-injected-app-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    for (const [file, hash] of Object.entries(files)) {
      const input = await readFile(
        join(process.env.QUIL_SAMPLES, String(i + 3), file),
      );
      assert.equal(createHash("sha256").update(input).digest("hex"), hash);
      const output = join(root, file);
      await mkdir(dirname(output), { recursive: true });
      await writeFile(output, input);
    }
    await writeFile(
      join(root, "index.html"),
      html.replace("/main.jsx", "/src/main.tsx"),
    );
    const inputs = Object.keys(files);
    const mapper = ok(
      await createMapper(
        root,
        inputs.filter((f) => f.endsWith(".tsx")),
        [
          "index.html",
          ...inputs.filter(
            (f) => !f.endsWith(".tsx") && !f.endsWith(".module.css"),
          ),
        ],
        { cssInJs: true },
      ),
    );
    t.after(() => mapper.close());
    // Isolate Vite's optimized dependencies across concurrently running fixtures.
    const server = await createServer({
      cacheDir: join(root, "node_modules", ".vite"),
      root,
      configFile: false,
      logLevel: "error",
      resolve: { alias: { "@": join(root, "src") } },
      plugins: [mapper.plugin],
      server: { host: "127.0.0.1", port: 0, hmr: false },
    });
    t.after(() => server.close());
    await server.listen();
    const page = await openPreview(t);
    page.setDefaultTimeout(8000);
    const origin = new URL(server.resolvedUrls.local[0]).origin;
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (response) => {
      if (response.status() >= 400)
        errors.push(response.status() + " " + response.url());
    });
    const market = Promise.withResolvers();
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if (!i && url.hostname === "api.coingecko.com") {
        await market.promise;
        return route.fulfill({ json: [] });
      }
      errors.push(url.hostname);
      return route.abort();
    });
    await page.goto(origin);
    const heading = page.locator("h1");
    assert.equal(
      await heading.textContent(),
      i ? "React + Typescript TODOs" : "CryptoLens",
    );
    const session = ok(await mapper.attach(page, origin));
    // Verify both sides of the asynchronous loading transition. A selection
    // captured while skeletons were mounted must expire when they disappear.
    if (!i) {
      await page.getByRole("button", { name: /Loading/ }).waitFor();
      const box = await heading.boundingBox();
      const loading = ok(await session.select({ x: box.x + 2, y: box.y + 2 }));
      market.resolve();
      await page.getByRole("button", { name: "Refresh" }).waitFor();
      assert.equal(
        (await session.cssInJsWidth(loading.observation)).error.code,
        "STALE_TARGET",
      );
      // Refresh becomes visible before its opacity transition ends. The
      // mapper includes active animations in its evidence, so a new selection
      // must be taken after that transition, not halfway through it.
      await page.waitForFunction(() =>
        document.getAnimations().every((animation) =>
          animation.playState === "finished" ||
          animation.effect?.getComputedTiming().endTime === Infinity,
        ),
      );
    }
    const bounds = await heading.boundingBox();
    const selected = ok(
      await session.select({ x: bounds.x + 2, y: bounds.y + 2 }),
    );
    assert.equal(selected.observation.text, await heading.textContent());
    assert.equal(
      selected.jsx.file,
      i ? "src/App.tsx" : "src/components/CryptoTracker.tsx",
    );
    assert.equal(
      (await session.cssInJsWidth(selected.observation)).error.code,
      "UNSUPPORTED",
    );
    if (!i) {
      const theme = () =>
        page.evaluate(() =>
          getComputedStyle(document.documentElement).getPropertyValue(
            "--color-bg-primary",
          ),
        );
      const before = await theme();
      await page.getByRole("button", { name: /Switch to/ }).click();
      assert.notEqual(await theme(), before);
    } else {
      const input = page.locator("input");
      const box = await input.boundingBox();
      const control = ok(await session.select({ x: box.x + 5, y: box.y + 5 }));
      assert.equal(
        (await session.cssInJsWidth(control.observation)).error.code,
        "UNSUPPORTED",
      );
      await input.fill("Still interactive");
      await input.press("Enter");
      assert.equal(
        await page.locator("li").textContent(),
        "Still interactive×",
      );
    }
    for (const [file, hash] of Object.entries(files))
      assert.equal(
        createHash("sha256")
          .update(await readFile(join(root, file)))
          .digest("hex"),
        hash,
      );
    assert.deepEqual(errors, []);
  });

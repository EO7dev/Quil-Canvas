import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cp,
  symlink,
  readFile,
  mkdtemp,
  rm,
  writeFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { studio } from "./live-support.mjs";
import { setTimeout as delay } from "node:timers/promises";
test(
  "Turborepo basic web, shared Button, co-located fonts and isolated text edit",
  { timeout: 260000 },
  async (t) => {
    const src = resolve(process.env.QUIL_TURBOREPO, "apps/web");
    const modules = resolve(process.env.QUIL_TURBO_MODULES);
    const root = await mkdtemp(join(tmpdir(), "quil-web-"));
    const clean = [];
    t.after(async () => {
      try {
        for (const fn of clean.reverse()) await fn();
      } finally {
        await rm(root, { recursive: true, force: true, maxRetries: 4 });
      }
    });
    const copy = async (name) => {
      const dir = join(root, name);
      for (const f of [
        "app",
        "public",
        "next.config.js",
        "tsconfig.json",
        "package.json",
      ])
        await cp(join(src, f), join(dir, f), { recursive: true });
      await writeFile(
        join(dir, "next.config.js"),
        'export default {transpilePackages:["@repo/ui"]};',
      );
      if (name === "native")
        await cp(modules, join(dir, "node_modules"), {
          recursive: true,
          verbatimSymlinks: true,
        });
      else await symlink(modules, join(dir, "node_modules"), "junction");
      await cp(
        join(modules, ".package-lock.json"),
        join(dir, "package-lock.json"),
      );
      return dir;
    };
    const native = await copy("native"),
      app = await copy("reviewed");
    const listener = createServer().listen(0, "127.0.0.1");
    await once(listener, "listening");
    const port = String(listener.address().port);
    await new Promise((resolve) => listener.close(resolve));
    const server = spawn(
      process.execPath,
      [
        join(native, "node_modules/next/dist/bin/next"),
        "dev",
        "--turbopack",
        "-H",
        "127.0.0.1",
        "-p",
        port,
      ],
      {
        cwd: native,
        env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
        detached: true,
        stdio: ["ignore", "ignore", "inherit"],
      },
    );
    const stop = async () => {
      if (server.exitCode === null && server.signalCode === null) {
        const done = once(server, "exit");
        process.kill(-server.pid, "SIGTERM");
        await done;
      }
    };
    clean.push(stop);
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM,
    });
    clean.push(() => browser.close());
    const control = await browser.newPage();
    const url = "http://127.0.0.1:" + port;
    for (let i = 0; i < 100; i++) {
      try {
        await fetch(url);
        break;
      } catch {
        await delay(150);
      }
    }
    const response = await control.goto(url, { timeout: 60000 });
    assert.ok(
      response.ok(),
      (await control.locator("body").innerText()).slice(0, 500),
    );
    async function measure(p) {
      await p.getByRole("button", { name: "Open alert" }).waitFor();
      return p
        .locator("ol li")
        .last()
        .evaluate(async (e) => {
          await document.fonts.ready;
          const range = document.createRange();
          range.selectNodeContents(e);
          const r = e.getBoundingClientRect();
          return {
            width: r.width,
            height: r.height,
            fonts: [...document.fonts]
              .filter((f) => f.status === "loaded")
              .map((f) => f.family)
              .filter((n) => /geist/i.test(n) && !n.includes("nextjs"))
              .sort(),
            lines: range.getClientRects().length,
          };
        });
    }
    const metrics = [];
    for (const width of [390, 768, 1440]) {
      await control.setViewportSize({ width, height: 800 });
      metrics.push(await measure(control));
    }
    console.log("native metrics", metrics);
    assert.ok(metrics.every((m) => m.fonts.length));
    await browser.close();
    await stop();
    const file = join(app, "app/page.tsx"),
      before = await readFile(file, "utf8");
    const external = join(modules, "@repo/ui/src/button.tsx"),
      owner = await readFile(external, "utf8");
    const { runtime, page, live, frame, button, click, launch } = await studio(
      { after: (fn) => clean.push(fn) },
      app,
    );
    page.setDefaultTimeout(50000);
    try {
      await button("Review dev").waitFor();
      await runtime.agent("connect");
      await launch();
      for (const [i, width] of [390, 768, 1440].entries()) {
        const input = live.getByLabel("Viewport width");
        await input.fill(String(width));
        await input.blur();
        await frame.locator("body").evaluate(async (e, w) => {
          for (let i = 0; i < 80 && innerWidth !== w; i++)
            await new Promise(requestAnimationFrame);
          if (innerWidth !== w) throw Error("Viewport mismatch");
        }, width);
        const m = await measure(frame);
        console.log(width, m);
        for (const key of ["width", "height"])
          assert.ok(Math.abs(metrics[i][key] - m[key]) <= 1);
        assert.equal(m.lines, metrics[i].lines);
        assert.deepEqual(m.fonts, metrics[i].fonts);
      }
      await live.getByRole("button", { name: "Edit", exact: true }).click();
      await frame.locator("ol li").last().click();
      await live
        .getByRole("navigation", { name: "Element hierarchy" })
        .locator("strong")
        .filter({ hasText: /^li$/ })
        .waitFor();
      await live.getByLabel("Size property").selectOption("text");
      await click("Adjust text live");
      const panel = live.getByRole("region", { name: "Live text adjustment" });
      await panel
        .getByRole("button", { name: /This instance|Across the product/ })
        .first()
        .click();
      await panel.getByLabel("Live text value").fill("Review changes.");
      await click("Apply text");
      await live
        .getByText(/Saved text · Live value matches/)
        .first()
        .waitFor();
      assert.equal(
        await readFile(file, "utf8"),
        before.replace(
          "Save and see your changes instantly.",
          "Review changes.",
        ),
      );
      await click("Undo text adjustment");
      await live
        .getByText(/text undone · Live value matches/i)
        .first()
        .waitFor();
      assert.equal(await readFile(file, "utf8"), before);
      assert.equal(await readFile(external, "utf8"), owner);
      await click("Stop preview");
      await live.waitFor({ state: "detached" });
    } catch (e) {
      console.log((await page.locator("body").innerText()).slice(-850));
      throw e;
    }
  },
);

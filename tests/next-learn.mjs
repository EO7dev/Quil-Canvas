import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cp,
  mkdtemp,
  rm,
  symlink,
  readFile,
  writeFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { studio } from "./live-support.mjs";

// Supply an npm-installed vercel/next-learn dashboard checkout. Work on a
// disposable app, never mutate the checkout or copy dotenv credentials.
test(
  "Next Learn dashboard: launch, asset, edit, independent render and undo",
  { timeout: 180000 },
  async (t) => {
    assert.ok(process.env.QUIL_NEXT_LEARN);
    const from = resolve(process.env.QUIL_NEXT_LEARN);
    const root = await mkdtemp(join(tmpdir(), "quil-dashboard-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    for (const name of [
      "package.json",
      "app",
      "public",
      "tsconfig.json",
      "next.config.ts",
      "tailwind.config.ts",
      "postcss.config.js",
      ".env.example",
    ])
      await cp(join(from, name), join(root, name), { recursive: true });
    const complete = process.env.QUIL_NEXT_FINAL === "1";
    if (complete) {
      for (const name of ["auth.ts", "auth.config.ts", "proxy.ts"])
        await cp(join(from, name), join(root, name));
      await writeFile(
        join(root, "quil.next.json"),
        JSON.stringify({ allowProxy: true, ephemeralAuthSecret: true }),
      );
      // Avoid downloading Google fonts in a network-independent benchmark.
      await writeFile(
        join(root, "app/ui/fonts.ts"),
        'export const inter={className:""},lusitana={className:""};',
      );
    }
    await cp(
      join(from, "node_modules/.package-lock.json"),
      join(root, "package-lock.json"),
    );
    await symlink(
      join(from, "node_modules"),
      join(root, "node_modules"),
      "junction",
    );
    const file = join(root, "app/page.tsx"),
      original = await readFile(file, "utf8");
    const { runtime, page, frame, live, button, click, launch } = await studio(
      t,
      root,
    );
    page.setDefaultTimeout(40000);
    try {
      await button("Review dev").waitFor();
      await runtime.agent("connect");
      await launch();
      const target = frame.locator("main strong");
      await target.waitFor();
      assert.equal(await target.innerText(), "Welcome to Acme.");
      const url = await target.evaluate(
        (el) => el.ownerDocument.location.origin,
      );
      const asset = await page.request.get(url + "/hero-desktop.png");
      assert.equal(asset.status(), 200);
      assert.deepEqual(
        await asset.body(),
        await readFile(join(root, "public/hero-desktop.png")),
      );
      if (complete) {
        assert.equal(
          await frame
            .locator("main > div")
            .first()
            .evaluate((el) => getComputedStyle(el).backgroundColor),
          "rgb(0, 112, 243)",
        );
        const redirect = await page.request.get(url + "/dashboard", {
          maxRedirects: 0,
        });
        assert.ok([302, 303, 307, 308].includes(redirect.status()));
        assert.equal(
          new URL(redirect.headers().location, url).pathname,
          "/login",
        );
      }
      await live.getByRole("button", { name: "Edit", exact: true }).click();
      await target.click();
      await live
        .getByRole("navigation", { name: "Element hierarchy" })
        .locator("strong")
        .filter({ hasText: /^strong$/ })
        .waitFor();
      await live.getByLabel("Size property").selectOption("text");
      await click("Adjust text live");
      const panel = live.getByRole("region", { name: "Live text adjustment" });
      await panel
        .getByRole("button", { name: "This instance", exact: true })
        .click();
      await panel.getByLabel("Live text value").fill("Welcome to Quil.");
      assert.equal(await readFile(file, "utf8"), original);
      await click("Apply text");
      await button("Undo text adjustment").waitFor();
      await live
        .getByText(/Saved text · Live value matches/)
        .first()
        .waitFor();
      await frame.getByText("Welcome to Quil.", { exact: true }).waitFor();
      assert.equal(
        await readFile(file, "utf8"),
        original.replace("Welcome to Acme.", "Welcome to Quil."),
      );
      const fresh = await page.context().browser().newPage();
      await fresh.goto(url);
      assert.equal(
        await fresh.locator("main strong").innerText(),
        "Welcome to Quil.",
      );
      await fresh.close();
      await click("Undo text adjustment");
      await button("Redo text adjustment").waitFor();
      await live
        .getByText(/text undone · Live value matches/i)
        .first()
        .waitFor();
      assert.equal(await readFile(file, "utf8"), original);
      await frame.getByText("Welcome to Acme.", { exact: true }).waitFor();
      await click("Stop preview");
      await live.waitFor({ state: "detached" });
    } catch (e) {
      console.log(
        (await page.locator("body").innerText()).slice(-1200),
        page.frames().map((f) => f.url()),
      );
      for (const f of page.frames().slice(1))
        console.log(
          (
            await f
              .locator("body")
              .innerText({ timeout: 1000 })
              .catch(() => "")
          ).slice(0, 900),
        );
      throw e;
    }
  },
);

import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { studio, fixture } from "./live-support.mjs";
import { registerOrbit } from "../scripts/orbit-states.mjs";

export const scenes = JSON.parse(
  await readFile("practice/scenes.json", "utf8"),
);
test(
  "Orbit · all registered states activate and reset in the connected studio",
  { timeout: 180000 },
  async (t) => {
    const f = await fixture(t);
    for (const file of [
      "index.html",
      "app.css",
      "main.jsx",
      "SplitBill.jsx",
      "split-bill.css",
      "flows.jsx",
      "fixtures.js",
      "scenes.json",
    ])
      await f.write(file, await readFile("practice/" + file));
    const state = await mkdtemp(join(tmpdir(), "orbit-test-"));
    t.after(() => rm(state, { recursive: true, force: true }));
    await registerOrbit(f.root, state);
    await registerOrbit(f.root, state);
    const { page, live, frame, launch, errors } = await studio(t, f.root, {
      state,
    });
    await launch();
    const button = (name) => live.getByRole("button", { name, exact: true });
    let route = "/";
    for (const [path, key, label] of scenes) {
      if (route !== path) {
        await live.getByLabel("Local route").fill(path);
        await button("Go").click();
        route = path;
      }
      await live.getByText("Live", { exact: true }).waitFor();
      await button(label).click();
      await live.getByText("Scenario · verified", { exact: true }).waitFor();
      await frame.locator('[data-quil-evidence="' + key + '"]').waitFor();
      await button("Reset scenario").click();
      await button("Reset scenario").waitFor({ state: "hidden" });
      assert.equal(
        await frame.locator('[data-quil-evidence="' + key + '"]').count(),
        0,
      );
      console.log("Verified", key);
    }
    await button("Artboards").click();
    const boards = page.locator(".boards");
    await boards.getByLabel("Artboard state").selectOption("orbit.saved");
    await boards.getByText("Shown", { exact: true }).first().waitFor();
    assert.deepEqual(errors, []);
  },
);
import { chromium } from "playwright-core";
import { createServer } from "vite";
test(
  "Orbit · cross-page flows, boundaries, mobile navigation and responsive layouts",
  { timeout: 90000 },
  async (t) => {
    const server = await createServer({
      root: "practice",
      server: { host: "127.0.0.1", port: 0 },
    });
    await server.listen();
    t.after(() => server.close());
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    });
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 1366, height: 850 },
    });
    page.setDefaultTimeout(4500);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const url = server.resolvedUrls.local[0];
    const btn = (name) => page.getByRole("button", { name, exact: true });
    const go = (name) =>
      page
        .getByRole("navigation")
        .getByRole("link", { name, exact: true })
        .click();
    await page.goto(url);
    await page.locator(".balance").waitFor();
    if (process.env.QUIL_CHECK_SHOTS)
      await page.screenshot({
        path: join(process.env.QUIL_CHECK_SHOTS, "orbit.png"),
        fullPage: true,
      });
    await go("Payments");
    const amount = page.getByLabel(/Amount/);
    for (const bad of ["-22", "3.555", "0", "1e3", "30000"]) {
      await amount.fill(bad);
      assert(await btn("Review transfer").isDisabled());
    }
    await amount.fill("125.50");
    await btn("Review transfer").click();
    await page.keyboard.press("Escape");
    await btn("Review transfer").click();
    await btn("Confirm demo transfer").click();
    await page.getByText("Transfer completed").waitFor();
    await go("Overview");
    assert.equal(
      await page.locator(".balance strong").innerText(),
      "$24,734.50",
    );
    await go("Transactions");
    await page.getByLabel("Search activity").fill("Ada Cole");
    assert.equal(await page.locator(".transaction").count(), 1);
    await page.locator(".transaction").click();
    await btn("Report a problem").click();
    await btn("Confirm dispute").click();
    await page.locator("em[data-status=Disputed]").waitFor();
    await go("Cards");
    await btn("Freeze card").click();
    await btn("Confirm").click();
    await btn("Unfreeze card").waitFor();
    await go("Invoices");
    await btn("New invoice").click();
    await page.getByLabel("Service").fill("Accounting");
    await amount.fill("200");
    await btn("Create demo invoice").click();
    await go("Customers");
    await page.getByText("$1,400.00").waitFor();
    await go("Budgets");
    await btn("Edit Software").click();
    await page.getByLabel(/Budget \(USD/).fill("500");
    await btn("Save budget").click();
    await page.getByText(/over budget/).waitFor();
    await go("Savings");
    await btn("Add funds").click();
    await amount.fill("1801");
    assert(await btn("Move to savings").isDisabled());
    await amount.fill("1800");
    await btn("Move to savings").click();
    await page.getByText("Goal reached").waitFor();
    await go("Settings");
    await page.getByLabel("Display name").fill("Karo");
    await btn("Save preferences").click();
    await go("Overview");
    await page.getByText("Good morning, Karo").waitFor();
    await page.reload();
    await page.getByText("Good morning, Alex").waitFor();
    const routes = [...new Set(scenes.map((s) => s[0]))];
    assert.equal(routes.length, 11);
    for (const width of [1280, 768, 375, 320]) {
      await page.setViewportSize({ width, height: 820 });
      for (const path of routes) {
        if (width <= 1000) await btn("Open menu").click();
        await page.locator('nav a[href="' + path + '"]:visible').click();
        await page.waitForURL(new URL(path, url).href);
        await page.evaluate(() => document.fonts.ready);
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          path + " overflow at " + width,
        );
        if (process.env.QUIL_CHECK_SHOTS && width === 375)
          await page.screenshot({
            path: join(
              process.env.QUIL_CHECK_SHOTS,
              (path.slice(1) || "home") + ".png",
            ),
            fullPage: true,
          });
      }
    }
    assert.deepEqual(errors, []);
  },
);
test(
  "Orbit · bill splitting conserves cents, validates, confirms once and stays local",
  { timeout: 60000 },
  async (t) => {
    const server = await createServer({
      root: "practice",
      server: { host: "127.0.0.1", port: 0 },
    });
    await server.listen();
    t.after(() => server.close());
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    });
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 1366, height: 900 },
    });
    page.setDefaultTimeout(4500);
    const errors = [],
      writes = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => {
      if (!["GET", "HEAD"].includes(r.method())) writes.push(r.method());
    });
    const go = (path) =>
      page.locator('nav a[href="' + path + '"]:visible').click();
    await page.goto(server.resolvedUrls.local[0]);
    await go("/split");
    const amount = page.locator("#amount"),
      people = page.locator("#people");
    const review = async (value, count) => {
      await amount.fill(value);
      await people.fill(String(count));
      await page.locator("#review").click();
    };
    for (const [value, count] of [
      ["", 3],
      ["0", 3],
      ["-10", 2],
      ["1.234", 2],
      ["0.01", 3],
      ["100000", 3],
      ["10", 1],
      ["10", 9],
      ["10", 2.5],
    ]) {
      await review(value, count);
      await page.locator("#invalid").waitFor();
      assert.equal(await page.locator("#confirm").count(), 0);
    }
    for (const [cents, count] of [
      [2, 2],
      [9, 8],
      [1001, 7],
      [9999900, 8],
      [10000, 3],
    ]) {
      const value = (cents / 100).toFixed(2);
      await review(value, count);
      await page.locator("#summary").waitFor();
      const shares = await page
        .locator("[data-share-cents]")
        .evaluateAll((rows) => rows.map((r) => Number(r.dataset.shareCents)));
      assert.deepEqual(
        shares,
        Array.from(
          { length: count },
          (_, i) => Math.floor(cents / count) + Number(i < cents % count),
        ),
      );
      await page.locator("#back").click();
      assert.equal(Number(await amount.inputValue()), cents / 100);
      assert.equal(Number(await people.inputValue()), count);
    }
    await page.locator("#review").click();
    await page.locator("#confirm").click();
    await page.locator("#pending").waitFor();
    assert.equal(await page.locator("#confirm:enabled").count(), 0);
    await page.locator("#success").waitFor();
    await page.locator("#reset").click();
    await amount.waitFor();
    await go("/payments");
    await go("/split");
    await page
      .locator("main")
      .getByText(/100\.00/)
      .first()
      .waitFor();
    await page.reload();
    await amount.waitFor();
    assert.equal(await page.locator("#success").count(), 0);
    assert.deepEqual(writes, []);
    assert.deepEqual(errors, []);
  },
);
test(
  "Orbit · compare the two alternative splits and merge only the selected one",
  { timeout: 100000 },
  async (t) => {
    const f = await fixture(t);
    for (const name of [
      "main.jsx",
      "SplitBill.jsx",
      "split-bill.css",
      "app.css",
      "index.html",
      "fixtures.js",
      "flows.jsx",
      "scenes.json",
    ])
      await f.write(name, await readFile("practice/" + name));
    const { withAgents } = await import("../scripts/agents.mjs");
    const { digest, snapshot } = await import("../scripts/visual-review.mjs");
    const hash = () => digest(snapshot(f.root)),
      baseline = hash();
    const { page, click, launch, errors } = await studio(t, f.root, {
      review: withAgents(f.root),
      hybrid: true,
    });
    await page.setViewportSize({ width: 1480, height: 1100 });
    await launch();
    await click("Agent");
    page.setDefaultTimeout(17000);
    page.on("dialog", (d) => d.accept());
    const cards = page.locator(".qaBoards section");
    const drafts = [];
    for (const path of ["circle", "quick-split"]) {
      const json = await readFile("docs/orbit/" + path + ".json", "utf8");
      const draft = JSON.parse(json);
      drafts.push(draft);
      await page.getByLabel("Agent request").fill(draft.name);
      await page.getByLabel("Target route").fill("/split");
      await click("Prepare external handoff");
      await page.getByLabel("Agent response").fill(json);
      await click("Import proposal");
      await cards.locator("strong").filter({ hasText: draft.name }).waitFor();
    }
    const act = async (i, name) => {
      await cards
        .nth(i)
        .getByRole("button", { name: "Review changes" })
        .click();
      await click(name);
    };
    const frame = (i) => cards.nth(i).frameLocator("iframe");
    for (const i of [0, 1]) {
      await act(i, "Preview artboard");
      await frame(i).locator("#amount").waitFor();
    }
    const a = await cards.nth(0).locator("iframe").boundingBox();
    const b = await cards.nth(1).locator("iframe").boundingBox();
    assert(
      a.width >= 380 &&
        b.width >= 380 &&
        a.x + a.width <= b.x &&
        Math.abs(a.y - b.y) < 80,
    );
    assert.notEqual(
      await cards.nth(0).locator("iframe").getAttribute("src"),
      await cards.nth(1).locator("iframe").getAttribute("src"),
    );
    for (const i of [0, 1]) {
      await frame(i)
        .locator("#amount")
        .fill(i ? "25" : "100");
      await frame(i).locator("#people").fill("3");
      await frame(i).locator("#review").click();
      await frame(i).locator("#summary").waitFor();
    }
    const shares = (i) =>
      frame(i)
        .locator("[data-share-cents]")
        .evaluateAll((rows) => rows.map((r) => Number(r.dataset.shareCents)));
    assert.deepEqual(await shares(0), [3334, 3333, 3333]);
    assert.deepEqual(await shares(1), [834, 833, 833]);
    assert.equal(hash(), baseline);
    await act(1, "Merge selection");
    await page.getByText("Undo last merge").waitFor();
    for (const file of drafts[1].files)
      assert.equal(
        await readFile(join(f.root, file.path), "utf8"),
        file.content,
      );
    assert.notEqual(hash(), baseline);
    await click("Undo last merge");
    await page.getByText("Undo last merge").waitFor({ state: "hidden" });
    assert.equal(hash(), baseline);
    assert.deepEqual(errors, []);
  },
);

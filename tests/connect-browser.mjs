import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { once } from "node:events";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { chromium } from "playwright-core";
import { fixture } from "./live-support.mjs";

test(
  "C09 built connector opens a trusted app after review, renders a real Vite page and observes an external edit",
  { timeout: 90000 },
  async (t) => {
    const f = await fixture(t);
    // Deliberately collide with Quil's token names and retain the guest's type.
    const guest = `:root { --q-action: #275ef6; }
article { width: 200px; color: var(--q-action); font: 19px serif; }`;
    await f.write("app.css", guest);
    async function assertGuest(locator) {
      assert.deepEqual(
        await locator.evaluate((el) => {
          const style = getComputedStyle(el);
          return [
            style.color,
            style.fontFamily,
            style.fontSize,
            style.getPropertyValue("--q-ui"),
            document.fonts.size,
          ];
        }),
        ["rgb(39, 94, 246)", "serif", "19px", "", 0],
      );
    }
    const home = await mkdtemp(join(tmpdir(), "quil-ui-"));
    t.after(() => rm(home, { recursive: true, force: true }));
    const studio = process.env.QUIL_TEST_STUDIO;
    const child = spawn(
      process.execPath,
      [
        process.env.QUIL_TEST_CLI ?? resolve("dist/connect/runtime/cli.mjs"),
        "--no-open",
        ...(studio ? ["--studio=" + studio] : []),
      ],
      {
        cwd: f.root,
        env: { ...process.env, HOME: home, USERPROFILE: home },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    const exit = once(child, "exit");
    t.after(async () => {
      if (child.exitCode === null) child.kill();
      await exit;
    });
    const lines = createInterface({ input: child.stdout });
    const url = await Promise.race([
      once(lines, "line").then(([url]) => url),
      exit.then(() => {
        throw Error("Connector startup failed");
      }),
    ]);
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    });
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(12000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.name));
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    if (studio === "https://studio.example") {
      await page.route("https://studio.example/**", (route) =>
        route.fulfill({ path: "dist/index.html", contentType: "text/html" }),
      );
      await page
        .context()
        .grantPermissions(["local-network-access"], { origin: studio });
    }
    await page.goto(url);
    assert.equal(new URL(page.url()).hash, "");
    if (studio) assert.equal(new URL(page.url()).origin, studio);
    await click("Open project");
    await click("Inspect npm");
    await click("Review dev");
    await page.getByText(/Edits write directly/).waitFor();
    await click("Approve and start");
    const live = page.getByRole("dialog", { name: "Application preview" });
    await live.getByText("Live", { exact: true }).waitFor();
    assert.equal(await live.getByRole("button", {name:"Globals", exact:true}).count(), studio ? 0 : 1);
    const article = page
      .frameLocator('iframe[title="Imported application"]')
      .locator("article");
    await article.waitFor();
    assert.equal(await article.evaluate((el) => el.offsetWidth), 200);
    await assertGuest(article);
    await click("Artboards");
    const board = page.locator(".board").nth(2);
    await board.locator(".board-pick").waitFor();
    const item = board.frameLocator("iframe").locator("article");
    const box = await item.boundingBox();
    assert.ok(box);
    await assertGuest(item);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const width = page.locator(".boards").getByLabel("New size in pixels");
    await width.waitFor();
    assert.ok((await width.boundingBox()).width >= 100);
    await assertGuest(item);
    assert.equal(await readFile(join(f.root, "app.css"), "utf8"), guest);
    await click("Back to preview");
    // Simulate a catalog scan racing with route generation. Only reissue
    // the read. A second launch or write would be a regression.
    let blocked = false;
    await page.route("**/rpc", async route => {
      const request = route.request();
      if (request.method() === "POST" && request.postDataJSON()[0] === "rescan" && !blocked) {
        blocked = true;
        return route.fulfill({json:{ok:false,error:{module:"project",code:"BUSY",
          retryable:false,message:"Another project operation is active.",nextAction:"Retry."}}});
      }
      return route.continue();
    });
    const refreshed = page.waitForResponse(
      async (r) =>
        r.request().method() === "POST" &&
        r.url().endsWith("/rpc") &&
        r.request().postDataJSON()[0] === "rescan" && (await r.json()).ok,
    );
    await f.write("app.css", "article { width: 246px; }");
    for (
      let i = 0;
      i < 60 && (await article.evaluate((el) => el.offsetWidth)) !== 246;
      i++
    )
      await new Promise((r) => setTimeout(r, 100));
    assert.equal(await article.evaluate((el) => el.offsetWidth), 246);
    assert.ok((await (await refreshed).json()).ok);
    assert.equal(blocked, true);
    await live.getByText("Catalog may be stale").waitFor({ state: "hidden" });
    await live.getByRole("button", { name: "Edit", exact: true }).click();
    await live.getByRole("button", { name: "Interact", exact: true }).waitFor();
    await article.click();
    await live.getByLabel("Size property").waitFor();
    assert.deepEqual(errors, []);
    assert.equal(
      await readFile(join(f.root, "app.css"), "utf8"),
      "article { width: 246px; }",
    );
  },
);

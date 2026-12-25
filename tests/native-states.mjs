import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { appearanceDefinitions } from "../src/engine/commands/appearance.mjs";

const guest = "const appearance=("+appearanceDefinitions.toString()+")();\n"+(
  await Promise.all(
    ["identity", "geometry", "layout-guest", "playback", "inspection"].map(
      (name) =>
        readFile(
          new URL("../runtime/" + name + ".js", import.meta.url),
          "utf8",
        ),
    ),
  )
).join("\n");

const css = `
  body { margin: 0; }
  main { padding: 32px; }
  .card { width: 160px; height: 64px; color: rgb(0, 0, 0); background-color: rgb(255, 255, 255); }
  .card:hover { color: rgb(0, 0, 255); }
  .card:active { background-color: rgb(255, 255, 0); }
`;

for (const [doctype, mode] of [
  ["<!doctype html>", "CSS1Compat"],
  ["", "BackCompat"],
]) {
  test("native hover and active remain observable in " + mode, async (t) => {
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    });
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 800, height: 600 },
    });
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("http://127.0.0.1:4321/", (route) =>
      route.fulfill({
        contentType: "text/html",
        body:
          doctype +
          "<html><head><style>" +
          css +
          '</style></head><body><main><article class="card">Card</article></main></body></html>',
      }),
    );
    await page.goto("http://127.0.0.1:4321/");
    assert.equal(await page.evaluate(() => document.compatMode), mode);
    await page.addScriptTag({ content: guest });
    await page.evaluate(() => {
      // Ordinary inspection has no framework module registry in this page.
      if (typeof previewDriver !== "undefined")
        throw Error("Unexpected driver");
      const engine = createInspection(
        () => {},
        () => true,
      );
      engine.start();
      const routeInstance = engine.context().routeInstance;
      const send = (action, data = {}) =>
        engine.request({ action, routeInstance, ...data });
      const target = send("point", { x: 44, y: 44 }).value;
      if (!target) throw Error("Missing mounted target");
      const node = document.querySelector("article");
      window.nativeStateProbe = {
        read() {
          const result = send("inspect", target);
          if (result.error) throw Error(result.error);
          const style = getComputedStyle(node);
          return {
            states: result.value.states,
            hover: layoutRuleActive(node, { kind: "hover" }),
            active: layoutRuleActive(node, { kind: "active" }),
            nativeHover: node.matches("article:hover"),
            nativeActive: node.matches("article:active"),
            bareHover: node.matches(":hover"),
            color: style.color,
            background: style.backgroundColor,
            mode: document.compatMode,
          };
        },
        previewWithoutDriver() {
          const edit = send("mode", { mode: "edit" });
          const select = send("select", target);
          const preview = send("interaction-preview", {
            ...target,
            state: "hover",
          });
          const clear = send("interaction-preview", {
            ...target,
            state: "clear",
          });
          return { edit, select, preview, clear };
        },
        stop() {
          engine.stop();
        },
      };
    });
    const read = () => page.evaluate(() => window.nativeStateProbe.read());
    const check = (view, hover, active) => {
      assert.equal(view.mode, mode, "inspection must preserve document mode");
      assert.equal(view.nativeHover, hover);
      assert.equal(view.nativeActive, active);
      assert.equal(view.states.includes("hover"), hover);
      assert.equal(view.states.includes("active"), active);
      assert.equal(view.hover, hover);
      assert.equal(view.active, active);
      assert.equal(view.color, hover ? "rgb(0, 0, 255)" : "rgb(0, 0, 0)");
      assert.equal(
        view.background,
        active ? "rgb(255, 255, 0)" : "rgb(255, 255, 255)",
      );
    };

    check(await read(), false, false);
    await page.locator("article").hover({ position: { x: 12, y: 12 } });
    await page.waitForFunction(() =>
      document.querySelector("article").matches("article:hover"),
    );
    const hovered = await read();
    check(hovered, true, false);
    // Bare :hover excludes non-links in quirks mode, despite real CSS hover.
    assert.equal(hovered.bareHover, mode === "CSS1Compat");
    console.log("native hover", {
      mode,
      bare: hovered.bareHover,
      qualified: hovered.nativeHover,
      observed: hovered.states.includes("hover"),
      layout: hovered.hover,
    });

    await page.mouse.down();
    await page.waitForFunction(() =>
      document.querySelector("article").matches("article:active"),
    );
    check(await read(), true, true);
    await page.mouse.up();
    await page.waitForFunction(
      () => !document.querySelector("article").matches("article:active"),
    );
    check(await read(), true, false);

    await page.mouse.move(300, 200);
    await page.waitForFunction(
      () => !document.querySelector("article").matches("article:hover"),
    );
    check(await read(), false, false);
    assert.deepEqual(
      await page.evaluate(() => window.nativeStateProbe.previewWithoutDriver()),
      {
        edit: { value: null },
        select: { value: null },
        preview: { error: "UNSUPPORTED" },
        clear: { value: null },
      },
    );
    check(await read(), false, false);
    assert.equal(
      await page.locator("[data-quil-interaction-preview]").count(),
      0,
    );
    assert.equal(await page.locator("style").textContent(), css);
    await page.evaluate(() => window.nativeStateProbe.stop());
    assert.deepEqual(errors, []);
  });
}

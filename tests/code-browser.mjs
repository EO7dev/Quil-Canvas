import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fixture, studio, css, jsx } from "./live-support.mjs";
import { hash } from "../src/engine/project/disk.ts";

test(
  "cooperative edits refresh open Code, disconnect preserves history, and external changes stay separate",
  { timeout: 90000 },
  async (t) => {
    const f = await fixture(t);
    const { runtime, page, launch, click, errors } = await studio(t, f.root, {
      writes: true,
    });
    const conflicts = [];
    page.on("response", (r) => {
      if (r.status() === 409) conflicts.push(r.request().postDataJSON()[0]);
    });
    await launch();
    await runtime.agent("connect");
    await click("Code");
    const dialog = page.getByRole("dialog", { name: "Code review" });
    await dialog.getByText("No saved edits in this session.").waitFor();
    async function save(path, before, content) {
      const { change } = await runtime.agent("begin_change", {
        path,
        revision: hash(before),
      });
      return runtime.agent("submit_patch", { change, content });
    }
    const modified = jsx + "\n// <img src=x onerror=alert(1)>\n";
    await save("main.jsx", jsx, modified);
    await dialog.locator(".qcAdd").filter({ hasText: "<img" }).waitFor();
    assert.equal(await dialog.locator("img").count(), 0);
    const line = dialog.locator(".qcAdd code").first();
    await line.evaluate(() => document.fonts.ready);
    assert.deepEqual(
      await line.evaluate((el) => [
        getComputedStyle(el).fontFamily.split(",")[0].replaceAll('"', ""),
        getComputedStyle(el).lineHeight,
        el.closest(".qcSplit, .qcInline").offsetHeight,
      ]),
      ["Atkinson Hyperlegible Mono Variable", "24px", 24],
    );
    const bulk =
      css +
      "\n" +
      Array.from(
        { length: 420 },
        (_, i) => ".block" + i + " { opacity: 1; }",
      ).join("\n");
    await save("app.css", css, bulk);
    await runtime.agent("disconnect");
    await dialog.getByRole("button", { name: /app.css/ }).click();
    const view = dialog.locator(".qcView");
    await view
      .getByText(/block0 /)
      .first()
      .waitFor();
    assert.ok((await view.locator(".qcAdd").count()) <= 130);
    await view.evaluate((el) => (el.scrollTop = el.scrollHeight));
    await view.getByText(/block419/).waitFor();
    await f.write("app.css", "/* private outside change */");
    await dialog.getByText(/File changed outside Quil/).waitFor();
    assert.doesNotMatch(await dialog.innerText(), /private outside change/);
    await dialog.getByRole("button", { name: /main.jsx/ }).click();
    await dialog.locator(".qcAdd").filter({ hasText: "<img" }).waitFor();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await readFile(join(f.root, "main.jsx"), "utf8"), modified);
    assert.equal(
      await readFile(join(f.root, "app.css"), "utf8"),
      "/* private outside change */",
    );
    assert.deepEqual(errors, []);
    assert.deepEqual(conflicts, []);
  },
);

import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { fixture, studio } from "./live-support.mjs";

test("Inspector shortcut retains selection and groups independent declarations", async (t) => {
  const f = await fixture(t);
  const css =
    "article{color:#231144;font-size:28px} .one{color:#231144} .two{color:#231144}";
  await f.write("app.css", css);
  const { page, frame, launch, click, errors } = await studio(t, f.root);
  page.setDefaultTimeout(22000);
  await launch();
  await click("Edit");
  await frame.locator("article").click();
  await click("Compare in Globals");
  const sheet = page.getByRole("dialog", { name: "Globals" });
  await sheet.locator('[aria-busy="false"]').waitFor();
  assert.equal(await sheet.getByLabel("Evidence").inputValue(), "Observed");
  await sheet.getByLabel("Category").selectOption("Typography");
  await sheet.getByText("28px", { exact: true }).first().waitFor();
  assert.match(await sheet.innerText(), /Selected/);
  await sheet.getByLabel("Category").selectOption("Colours");
  await sheet.getByLabel("Evidence").selectOption("Repeated");
  const row = sheet.getByRole("button").filter({ hasText: "3 sites" });
  await row.click();
  assert.match(await sheet.innerText(), /\.one/);
  await sheet
    .getByRole("button")
    .filter({ hasText: "Back to Colours" })
    .click();
  assert.equal(await row.evaluate((el) => el === document.activeElement), true);
  await page.keyboard.press("Escape");
  await sheet.waitFor({ state: "detached" });
  await page.getByRole("button", { name: "Compare in Globals" }).waitFor();
  assert.deepEqual(errors, []);
  assert.equal(await readFile(join(f.root, "app.css"), "utf8"), css);
});

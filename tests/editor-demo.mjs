import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
async function demo(t, width = 1440, height = 900) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  t.after(() => assert.deepEqual(errors, []));
  page.setDefaultTimeout(3500);
  await page.goto(new URL("../dist/index.html?demo", import.meta.url).href);
  await page.locator(".ocard").waitFor();
  await page.evaluate(() => document.fonts.ready);
  return {
    page,
    button: (name) => page.getByRole("button", { name, exact: true }),
    field: (name) => page.getByLabel(name, { exact: true }),
  };
}
test("D01 · drag, undo, named colors, title and session recovery", async (t) => {
  const { page, field, button } = await demo(t);
  const width = field("Width");
  const handle = await page.locator(".qresize.e").boundingBox();
  await page.mouse.move(
    handle.x + handle.width / 2,
    handle.y + handle.height / 2,
  );
  await page.mouse.down();
  await page.mouse.move(handle.x + 36, handle.y + handle.height / 2, {
    steps: 5,
  });
  await page.mouse.up();
  assert.ok(Number(await width.inputValue()) > 426);
  await button("Undo").click();
  assert.equal(await width.inputValue(), "426");
  await width.fill("452");
  await width.press("Enter");
  assert.equal(
    await page.locator(".ocard").evaluate((el) => el.style.width),
    "452px",
  );
  await field("Fill color").fill("#eeeeff");
  await button("Cancel").click();
  assert.equal(await field("Fill color").inputValue(), "#aeabff");
  await field("Fill color").fill("#5555aa");
  await button("Apply color").click();
  await button("Undo").click();
  assert.equal(await field("Fill color").inputValue(), "#aeabff");
  await button("Redo").click();
  assert.equal(await field("Fill color").inputValue(), "#5555aa");
  await page.locator(".otitle [data-part]").dblclick();
  await field("Page title").fill("Welcome, Jay");
  await button("Apply text").click();
  await page.reload();
  await page.getByText("Welcome, Jay").waitFor();
  assert.equal(await width.inputValue(), "452");
});
test("D01 · select does not activate app, edit open overlay and compare", async (t) => {
  const { page, field, button } = await demo(t);
  const row = page.locator("button.orow").first();
  const bounds = await row.boundingBox();
  await page.mouse.click(bounds.x + 45, bounds.y + 10);
  assert.equal(await page.locator(".odetail").count(), 0);
  await button("Interact (I)").click();
  await row.click();
  await page.locator(".odetail").waitFor();
  await page.keyboard.press("v");
  await page.locator(".odetail").click();
  await page.locator(".qobject").getByText("Details").waitFor();
  await field("Padding").fill("19");
  await field("Padding").press("Enter");
  await button("Preview").click();
  assert.equal(
    await page.locator(".odetail").evaluate((el) => el.style.padding),
    "19px",
  );
  await button("Close overlay").click();
  await button("Design").click();
  await button("Compare").click();
  await page.locator("dialog select").first().selectOption("3");
  await button("Compare artboards").click();
  assert.equal(await page.locator(".qpaper").count(), 2);
  await button("Exit compare").click();
  assert.equal(await page.locator(".qpaper").count(), 1);
  await field("Artboard state").selectOption("3");
  await page.getByText("Unable to load", { exact: false }).waitFor();
  await button("Interact (I)").click();
  await button("Retry").click();
  await page.locator(".ocard").waitFor();
});
test("D01 · narrow viewport and reviewed demo suggestion", async (t) => {
  const { page, field, button } = await demo(t, 390, 844);
  assert.equal(
    await page.locator(".qpaper").evaluate((el) => el.offsetWidth),
    390,
  );
  assert.equal(await page.locator(".qright,.qleft").count(), 0);
  await button("Agent").click();
  await page.getByText("Make balance card more compact").click();
  await button("Reject").click();
  await page.getByText("Make balance card more compact").click();
  await button("Apply suggestion").click();
  await button("Open properties").click();
  assert.equal(await field("Padding").inputValue(), "22");
  await button("Collapse properties").click();
  await button("Open navigation").click();
  await field("Search pages").fill("Payments");
  await page.locator(".qnavlist").getByText("Payments").click();
  await page.locator(".otitle").getByText("Payments").waitFor();
});
test("D01 · decline a shared change and keep a local override in comparison", async (t) => {
  const { page, field, button } = await demo(t);
  await field("Edit scope").selectOption("all");
  page.once("dialog", (dialog) => dialog.dismiss());
  await field("Padding").fill("39");
  await field("Padding").press("Enter");
  assert.equal(await field("Padding").inputValue(), "30");
  assert.equal(await button("Undo").isDisabled(), true);
  await field("Edit scope").selectOption("local");
  await field("Padding").fill("21");
  await field("Padding").press("Enter");
  await button("Compare").click();
  await button("Compare artboards").click();
  const cards = page.locator(".ocard");
  assert.deepEqual(
    await cards.evaluateAll((list) => list.map((el) => el.style.padding)),
    ["21px", "30px"],
  );
  await cards.last().click();
  await field("Edit scope").selectOption("all");
  page.once("dialog", (dialog) => dialog.accept());
  await field("Padding").fill("18");
  await field("Padding").press("Enter");
  assert.deepEqual(
    await cards.evaluateAll((list) => list.map((el) => el.style.padding)),
    ["21px", "18px"],
  );
  await button("Undo").click();
  assert.deepEqual(
    await cards.evaluateAll((list) => list.map((el) => el.style.padding)),
    ["21px", "30px"],
  );
});

test("Startup · unpaired and expired sessions never open a simulated project silently", async (t) => {
  const { page, button } = await demo(t);
  await page.goto(new URL("../dist/index.html", import.meta.url).href);
  await button("Setup instructions").click();
  await page
    .getByText("npm run studio -- /path/to/your/project", { exact: true })
    .waitFor();
  await button("Close").click();
  await page.goto(
    new URL("../dist/index.html#quil=invalid", import.meta.url).href,
  );
  await page.getByText("Open a fresh link", { exact: true }).waitFor();
  assert.equal(await page.locator(".ocard,.boards").count(), 0);
});

test("Studio · the dock, keyboard focus and setup guide use the packaged theme", async (t) => {
  const { page, button } = await demo(t, 390, 844);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const active = page.locator('.qtools [aria-pressed="true"]');
  assert.deepEqual(
    await active.evaluate((el) => {
      const css = getComputedStyle(el);
      return [
        css.color,
        css.backgroundColor,
        getComputedStyle(el.parentElement).backgroundColor,
      ];
    }),
    ["rgb(14, 14, 18)", "rgb(164, 153, 255)", "rgb(14, 14, 18)"],
  );
  await active.focus();
  await page.keyboard.press("Tab");
  assert.deepEqual(
    await page.locator(".qtools :focus-visible").evaluate((el) => {
      const css = getComputedStyle(el);
      return [css.outlineWidth, css.outlineColor];
    }),
    ["2px", "rgb(252, 252, 255)"],
  );
  await page.context().setOffline(true);
  await page.goto(new URL("../dist/index.html", import.meta.url).href);
  await button("Setup instructions").click();
  const code = page.locator(".start-command code");
  await code.waitFor();
  await page.evaluate(() => document.fonts.ready);
  for (const [locator, face] of [
    [button("Close"), "Next"],
    [code, "Mono"],
  ]) {
    const family = "Atkinson Hyperlegible " + face + " Variable";
    const font = await locator.evaluate(async (el) => {
      const css = getComputedStyle(el);
      const faces = await document.fonts.load(css.font, "Quil 0O1Il");
      return faces
        .filter((f) => f.status === "loaded")
        .map((f) => f.family.replaceAll('"', ""));
    });
    assert.ok(font.includes(family), family + " must load offline");
  }
  assert.ok(await code.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
});

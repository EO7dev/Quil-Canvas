import { _electron } from "playwright-core";
import { readFile, writeFile, cp, mkdtemp, rm } from "node:fs/promises";

import { join } from "node:path";
import assert from "node:assert/strict";
const dir = await mkdtemp(join(process.cwd(), ".test-"));
for (const name of [
  "package.json",
  "src",
  "desktop",
  "runtime",
  "dist",
  "example",
])
  await cp(name, join(dir, name), { recursive: true });
const file = join(dir, "example/cards.css");
const original = (await readFile(file, "utf8")).replace(
  /#operating\s*\{[^}]*\}/,
  (rule) =>
    rule
      .replace(/justify-self: \w+/, "justify-self: center")
      .replace(/width: \d+px/, "width: 302px"),
);
await writeFile(file, original);
let app;
async function open() {
  app = await _electron.launch({
    args: [
      ...(process.env.HEADLESS
        ? ["--ozone-platform=headless", "--disable-gpu"]
        : []),
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
      dir,
    ],
    timeout: 10000,
  });
  const p = await app.firstWindow();
  p.on("pageerror", (e) => console.error(e.message));
  await p.setViewportSize({ width: 1100, height: 740 });
  p.setDefaultTimeout(5000);
  await p.getByText("Saved locally").waitFor();
  return p;
}
const errors = [];
try {
  const p = await open();
  p.on("pageerror", (e) => errors.push(e.message));
  const f = p.frameLocator("iframe");
  const button = (name) => p.locator('button[title="' + name + '"]');
  const read = () => readFile(file, "utf8");
  const expected = original.replace("302px", "322px");
  async function check(width) {
    const geometry = await f
      .locator("article")
      .evaluateAll((nodes) =>
        nodes.map((n) => [n.offsetLeft, n.offsetWidth, n.offsetHeight]),
      );
    assert.deepEqual(geometry, [
      [(360 - width) / 2, width, 184],
      [0, 280, 184],
    ]);
    assert.equal(await read(), width === 302 ? original : expected);
  }
  async function saved() {
    await p.waitForFunction(
      () => document.querySelector(".status")?.textContent === "Saved locally",
    );
  }
  await f.locator("#operating").waitFor();
  await check(302);
  const box = await button("Resize width").boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  async function drag(steps) {
    await p.mouse.move(x, y);
    await p.mouse.down();
    if (steps === 150) {
      await button("Resize width").evaluate(
        (el, { x, y }) => {
          for (let i = 1; i < 150; i++)
            el.dispatchEvent(
              new PointerEvent("pointermove", {
                pointerId: 1,
                clientX: x + (10 * i) / 150,
                clientY: y,
                bubbles: true,
                isPrimary: true,
                buttons: 1,
              }),
            );
        },
        { x, y },
      );
      await p.mouse.move(x + 10, y);
    } else await p.mouse.move(x + 10, y, { steps });
    console.log("preview", steps);
  }
  for (const event of ["Escape", "lostpointercapture", "pointercancel"]) {
    await drag(2);
    if (event === "Escape") await p.keyboard.press("Escape");
    else await button("Resize width").dispatchEvent(event);
    await p.mouse.up();
    await saved();
    await check(302);
    assert.equal(await button("Undo").isDisabled(), true);
  }
  await drag(150);
  assert.equal(await read(), original);
  await p.mouse.up();
  await saved();
  await check(322);
  await button("Undo").click();
  await saved();
  await check(302);
  assert.equal(await button("Undo").isDisabled(), true);
  await button("Redo").click();
  await saved();
  await check(322);
  console.log("verified width");
  await button("Undo").click();
  await saved();
  await check(302);
  const width = p.getByLabel("Width", { exact: true });
  await width.focus();
  for (let i = 0; i < 20; i++) await p.keyboard.down("ArrowRight");
  await p.keyboard.up("ArrowRight");
  await saved();
  await check(322);
  console.log("verified width");
  assert.equal(await button("Redo").isDisabled(), true);
  await button("Undo").click();
  await saved();
  await check(302);
  // Inject a real verification mismatch after a confirmed disk replacement.
  await f.locator("#rules").evaluate((el) => {
    const original = el.replaceWith;
    el.replaceWith = function (...args) {
      original.apply(this, args);
      this.ownerDocument.getElementById("reserve").style.width = "250px";
    };
  });
  await drag(2);
  await p.mouse.up();
  await p.getByText("Saved, unverified", { exact: true }).waitFor();
  assert.equal(await read(), expected);
  const receipt = await p.evaluate(() => window.quil.history());
  assert.ok(receipt.pending);
  assert.equal(receipt.undo.length, 1);
  await f
    .locator("#reserve")
    .evaluate((el) => el.style.removeProperty("width"));
  await p.getByText("Verify again", { exact: true }).click();
  await saved();
  await check(322);
  assert.equal((await p.evaluate(() => window.quil.history())).undo.length, 1);
  await button("Undo").click();
  await saved();
  await check(302);
  await f.locator("#reserve").evaluate((el) => (el.style.width = "250px"));
  await drag(2);
  await p.mouse.up();
  await p.getByRole("alert").waitFor();
  assert.match(await p.getByRole("alert").innerText(), /UNSAFE_LAYOUT/);
  assert.equal(await read(), original);
  assert.deepEqual(errors, []);
  console.log(
    "PASS: centered 302 → 322 at x=19, inspector and handle, 150 moves, protected sibling, lost capture, cancel, undo/redo, unsafe geometry refused",
  );
} finally {
  if (app) await app.close();
  await rm(dir, { recursive: true, force: true });
}

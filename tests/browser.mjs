import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
});
try {
  const p = await browser.newPage({
    viewport: { width: 360, height: 800 },
    hasTouch: true,
  });
  p.setDefaultTimeout(3500);
  p.on("pageerror", (e) => console.error(e.message));
  p.on("console", (msg) => {
    if (msg.type() === "error") console.log(msg.text().slice(0, 180));
  });
  await p.goto(pathToFileURL("dist/index.html").href + "?cards");
  const f = p.frameLocator("iframe");
  const card = f.locator("#operating");

  await card.waitFor();
  const dimensions = () =>
    card.evaluate((el) => [el.offsetLeft, el.offsetWidth, el.offsetHeight]);
  assert.deepEqual(await dimensions(), [29, 302, 184]);
  const button = (title) => p.locator('button[title="' + title + '"]');
  await button("end").tap();
  assert.deepEqual(await dimensions(), [58, 302, 184]);
  const box = await button("Resize width").boundingBox();
  const x = box.x + 22,
    y = box.y + 22;
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + 33, y, { steps: 5 });
  assert.ok((await dimensions())[1] < 270);
  assert.match(await p.locator("pre").innerText(), /26\dpx/);
  await p.keyboard.press("Escape");
  await p.mouse.up();
  assert.deepEqual(await dimensions(), [58, 302, 184]);
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + 33, y, { steps: 5 });
  await p.mouse.up();
  await button("Undo").click();
  assert.deepEqual(await dimensions(), [58, 302, 184]);
  await button("Redo").click();
  assert.ok((await dimensions())[1] < 270);
  await button("Next card").tap();
  assert.equal(await f.locator("#reserve").evaluate((e) => e.offsetWidth), 280);
  await p.getByText("Interact", { exact: true }).tap();
  await f.locator("#reserve button").tap();
  assert.match(await f.locator("#reserve").innerText(), /4242/);
  await p.setViewportSize({ width: 1100, height: 720 });
  await p.getByText("Edit", { exact: true }).click();
  await button("Reset both cards").click();
  await button("Previous card").click();

  console.log(
    "PASS: alignment, pointer drag, live CSS, history, sibling and interaction",
  );
} finally {
  await browser.close();
}

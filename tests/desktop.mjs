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
try {
  let p = await open();
  await p.locator("button[title=end]").click();
  await p.waitForFunction(
    () => document.querySelector(".status")?.textContent === "Saved locally",
  );
  assert.equal(await readFile(file, "utf8"), original.replace("center", "end"));
  await app.close();
  p = await open();
  assert.match(await p.locator("pre").innerText(), /justify-self: end/);
  assert.equal(
    await p
      .frameLocator("iframe")
      .locator("#operating")
      .evaluate((el) => el.offsetLeft),
    58,
  );
  // An external editor changes the stylesheet while Quil is still open.
  await writeFile(file, original);
  await p.locator("button[title=start]").click();
  await p.getByRole("alert").waitFor();
  assert.match(await p.locator(".status").innerText(), /Unsaved/);
  assert.match(await p.locator("pre").innerText(), /justify-self: start/);
  assert.equal(await readFile(file, "utf8"), original);
  console.log("PASS: Electron edit, restart and stale write protection");
} finally {
  if (app) await app.close();
  await rm(dir, { recursive: true, force: true });
}

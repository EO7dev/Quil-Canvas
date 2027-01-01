import test from "node:test";
import assert from "node:assert/strict";
import {
  cp,
  readFile,
  writeFile,
  symlink,
  mkdtemp,
  rm,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { studio, fixture } from "./live-support.mjs";
const css =
  ":root{--brand:#635bff;--action:var(--brand)}.dark{--brand:#332211;--action:var(--brand)}.ordinary,.billing,.dark{color:var(--action)}.billing{--action:#008800}.partner{color:#635bff}";
const controls =
  '<div className="ordinary">Ordinary</div><div className="billing">Billing</div><div className="partner">Partner</div><div className="dark">Dark</div>';
async function exercise(t, root, file, selector) {
  const original = await readFile(file, "utf8");
  const { page, launch, frame, click, errors } = await studio(t, root);
  page.setDefaultTimeout(45000);
  try {
    await launch();
    await frame.locator(selector).first().waitFor();
    await click("Edit");
    await click("Globals");
    page.setDefaultTimeout(12000);
    const panel = page.getByRole("dialog", { name: "Globals" });
    const field = panel.getByRole("searchbox");
    await field.fill("--brand");
    const row = panel
      .getByRole("button")
      .filter({ hasText: "--brand" })
      .filter({ hasText: ":root" })
      .first();
    await row.click();
    const colours = () =>
      frame
        .locator(".ordinary,.billing,.partner,.dark")
        .evaluateAll((els) => els.map((el) => getComputedStyle(el).color));
    const before = await colours();
    const origin = await frame
      .locator(".ordinary")
      .evaluate((el) => el.ownerDocument.location.origin);
    async function independent(expected) {
      const fresh = await page.context().browser().newPage();
      try {
        await fresh.goto(origin);
        await fresh.locator(".ordinary").waitFor();
        assert.deepEqual(
          await fresh
            .locator(".ordinary,.billing,.partner,.dark")
            .evaluateAll((els) => els.map((el) => getComputedStyle(el).color)),
          expected,
        );
      } finally {
        await fresh.close();
      }
    }
    await panel.getByLabel(":root --brand").fill("#a499ff");
    await click("Preview changes");
    await panel.getByText(/nodes changed/).waitFor();
    const after = await colours();
    assert.equal(after[0], "rgb(164, 153, 255)");
    assert.deepEqual(after.slice(1), before.slice(1));
    assert.equal(await readFile(file, "utf8"), original);
    await click("Discard preview");
    await panel.getByText("Preview changes").waitFor();
    assert.deepEqual(await colours(), before);
    await click("Preview changes");
    await click("Apply globals");
    // The UI separately checks source and render. A disk-only receipt
    // cannot stand in for matching the preview in this acceptance test.
    await panel.getByText(/Saved · (mounted sample matches|resampled styles match)/).waitFor({ timeout: selector === "main strong" ? 38000 : 18000 });
    console.log("Receipt", await panel.getByRole("status").innerText());
    assert.equal(
      await readFile(file, "utf8"),
      original.replace("--brand:#635bff", "--brand:#a499ff"),
    );
    await independent(after);
    page.setDefaultTimeout(45000);
    await click("Undo global");
    await panel.getByText(/Undone ·/).waitFor();
    assert.equal(await readFile(file, "utf8"), original);
    await independent(before);
    await click("Redo global");
    await panel.getByText(/Redone ·/).waitFor();
    assert.equal(
      await readFile(file, "utf8"),
      original.replace("--brand:#635bff", "--brand:#a499ff"),
    );
    await click("Undo global");
    await panel.getByText(/Undone ·/).waitFor();
    assert.equal(await readFile(file, "utf8"), original);
    assert.deepEqual(errors, []);
  } catch (e) {
    console.log((await page.locator("body").innerText()).slice(-900), errors);
    throw e;
  }
}
test("React · source review protects dark, local and equal-literal controls", async (t) => {
  const f = await fixture(t);
  await f.write(
    "main.jsx",
    'import React from "react";import {createRoot} from "react-dom/client";import "./app.css";createRoot(document.getElementById("root")).render(<main>' +
      controls +
      "</main>)",
  );
  await f.write("app.css", css);
  await exercise(t, f.root, join(f.root, "app.css"), ".ordinary");
});
test("Orbit Finance · actual app, no selection, multiple pages of source and observed type", async (t) => {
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
  const { page, launch, click, errors } = await studio(t, f.root);
  page.setDefaultTimeout(24000);
  await launch();
  await click("Globals");
  const panel = page.getByRole("dialog", { name: "Globals" });
  try {
    await panel.getByLabel("Category").selectOption("Typography");
    await panel
      .getByRole("button")
      .filter({ hasText: "font" })
      .first()
      .waitFor();
    await panel.getByLabel("Evidence").selectOption("Observed");
    await panel
      .getByRole("button")
      .filter({ hasText: "font-size" })
      .first()
      .waitFor();
    await click("Close");
    assert.deepEqual(errors, []);
  } catch (e) {
    console.log((await panel.innerText()).slice(0, 600), errors);
    throw e;
  }
});
test(
  "Next Learn · dashboard with scoped token controls",
  { skip: !process.env.QUIL_NEXT_LEARN, timeout: 180000 },
  async (t) => {
    const from = resolve(process.env.QUIL_NEXT_LEARN);
    const root = await mkdtemp(join(tmpdir(), "quil-globals-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    for (const path of [
      "package.json",
      "app",
      "public",
      "tsconfig.json",
      "next.config.ts",
      "tailwind.config.ts",
      "postcss.config.js",
    ])
      await cp(join(from, path), join(root, path), { recursive: true });
    await cp(
      join(from, "node_modules/.package-lock.json"),
      join(root, "package-lock.json"),
    );
    await symlink(
      join(from, "node_modules"),
      join(root, "node_modules"),
      "junction",
    );
    const layout = join(root, "app/layout.tsx");
    await writeFile(
      layout,
      'import "./brand.css";\n' +
        (await readFile(layout, "utf8")).replace(
          "{children}</body>",
          controls + "{children}</body>",
        ),
    );
    const file = join(root, "app/brand.css");
    await writeFile(file, css);
    await exercise(t, root, file, "main strong");
  },
);
test("Multi-file theme review · no blind edits, byte-accurate undo and stale source refusal", async (t) => {
  const f = await fixture(t);
  await f.write(
    "main.jsx",
    'import React from "react";import {createRoot} from "react-dom/client";import "./app.css";import "./dark.css";createRoot(document.getElementById("root")).render(<main>' +
      controls +
      "</main>)",
  );
  const light =
    ":root{--brand:#635bff} body{background-color:#fff} .ordinary,.dark{color:var(--brand)}";
  const dark = ".dark{--brand:#332211}";
  await f.write("app.css", light);
  await f.write("dark.css", dark);
  const { page, frame, launch, click } = await studio(t, f.root);
  page.setDefaultTimeout(25000);
  await launch();
  await click("Edit");
  await click("Globals");
  const panel = page.getByRole("dialog", { name: "Globals" });
  async function open() {
    await panel
      .getByRole("button")
      .filter({ hasText: ":root" })
      .first()
      .click();
    await panel.getByLabel(":root --brand").fill("#a499ff");
    await panel.getByLabel(".dark --brand").fill("#110000");
    await click("Preview changes");
    await panel.getByText(/nodes changed/).waitFor();
  }
  try {
    await open();
    assert.equal(
      await frame.locator(".dark").evaluate((n) => getComputedStyle(n).color),
      "rgb(17, 0, 0)",
    );
    await click("Apply globals");
    await panel.getByText(/Saved ·/).waitFor();
    const read = (p) => readFile(join(f.root, p), "utf8");
    assert.equal(await read("dark.css"), dark.replace("#332211", "#110000"));
    assert.equal(await read("app.css"), light.replace("#635bff", "#a499ff"));
    await click("Undo global");
    await panel.getByText(/Undone ·/).waitFor();
    assert.equal(await read("app.css"), light);
    assert.equal(await read("dark.css"), dark);
    await open();
    await f.write("dark.css", dark + "/* external */");
    // HMR invalidates preview without requiring another user click.
    await panel
      .getByText(
        /STALE|Source changed|Board changed|UNVERIFIED|No immediate change/,
      )
      .waitFor();
    assert.equal(await read("dark.css"), dark + "/* external */");
    assert.equal(await read("app.css"), light);
  } catch (e) {
    console.log((await panel.innerText()).slice(0, 800));
    throw e;
  }
});

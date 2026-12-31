import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm, symlink } from "node:fs/promises";
import { resolve, join } from "node:path";

import { chromium } from "playwright-core";
import { createRegistry } from "../dist/project.cjs";
import { supervisor } from "../runtime/supervisor.mjs";
import { startLocal } from "../runtime/local.mjs";

const ok = (r) => {
  assert.equal(r.ok, true, JSON.stringify(r.error));
  return r.value;
};
const fault = (code) => (e) =>
  e.fault?.code === code && Boolean(e.fault.nextAction);
const jsx =
  'import React from "react";import {createRoot} from "react-dom/client";import "./app.css";createRoot(document.getElementById("root")).render(<article>Hello Quil</article>)';
const css = "article { width: 200px; }";
async function fixture(t, opts = {}) {
  const root = await mkdtemp(resolve(".test-runtime-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const write = (name, data) => writeFile(join(root, name), data);
  const pkg = JSON.stringify({
    name: "invoice",
    scripts: { dev: opts.dev ?? "vite", other: "exit 1" },
    packageManager: "npm@11",
    dependencies: { vite: "*", react: "*", "react-dom": "*" },
  });
  await write("package.json", pkg);
  await write(
    "index.html",
    '<!doctype html><meta name="quil-scenario" content="/empty"><div id="root"></div><script type="module" src="/main.jsx"></script>',
  );
  await write("main.jsx", jsx);
  await write("app.css", css);
  if (!opts.missing)
    await symlink(
      resolve("node_modules"),
      join(root, "node_modules"),
      process.platform === "win32" ? "junction" : "dir",
    );
  const registry = createRegistry();
  t.after(() => registry.shutdown());
  const [{ id }] = ok(
    await registry.port.discover(ok(await registry.grant(root))),
  );
  ok(await registry.port.selectWorkspace(id, "npm"));
  const host = supervisor(registry, () => id, "http://127.0.0.1:4200", opts);
  t.after(() => host.close());
  const run = host.handle;
  const review = () => run("review", id, "dev");
  const launch = async () => run("launch", id, (await review()).grant);
  return { root, id, write, pkg, run, review, launch, registry, host };
}
async function studio(t, root, options) {
  const runtime = await startLocal(root, options);
  let browser;
  t.after(async () => {
    try {
      await browser?.close();
    } finally {
      await runtime.stop();
    }
  });
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") console.log("console", m.text().slice(0, 180));
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const click = (name) => button(name).click();
  await page.goto(runtime.url);
  await click("Open project");
  if(options?.projectLabel) await page.getByText(options.projectLabel,{exact:true}).locator("..").getByRole("button",{name:"Inspect npm",exact:true}).click();
  else await click("Inspect npm");
  const live = page.getByRole("dialog", { name: "Application preview" });
  const frame = page.frameLocator('iframe[title="Imported application"]');
  const launch = async () => {
    await click("Review dev");
    const start = Date.now();
    await click("Approve and start");
    await live.waitFor();
    await live.getByText("Live", { exact: true }).waitFor();
    console.log("approval to content ms", Date.now() - start);
  };
  return { runtime, page, button, click, live, frame, launch, errors };
}

export { fixture, studio, ok, fault, jsx, css };

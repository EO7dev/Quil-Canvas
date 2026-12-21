import { instanceResolver } from "../desktop/instance.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { resolve, join } from "node:path";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "vite";
import tailwind from "@tailwindcss/vite";
import { scopedEdits } from "../desktop/scoped.mjs";
import { askScope } from "../src/editor/scope-dialog.mjs";
import { openPreview } from "./preview.mjs";
import { createMapper } from "../src/engine/mapping/index.ts";
import { matrix, materialize, ok } from "./shared-preview.mjs";
const original = `import React from 'react'
import {createRoot} from 'react-dom/client'
import './app.css'
function Card(props){return <article id={props.id} className={props.className}>Amount {props.amount}</article>}
function App(){
 const amount=24*2
 return <><Card id="first" amount={amount} className="w-64 md:w-80 lg:w-96"/>
 <Card id="second" amount={amount} className="w-64 md:w-80 lg:w-96"/>
 {Array.from({length:20},(_,i)=><Card key={i} id={'row'+i} amount={amount+i} className="w-64 md:w-80 lg:w-96"/>)}</>
}
createRoot(document.querySelector('#root')).render(<App/>)`;
test("the studio asks on edit, applies only the first caller and verifies clean production builds", async (t) => {
  const root = await mkdtemp(resolve(".test-review-"));
  await materialize(root, original);
  const file = join(root, "main.jsx");
  const mapper = ok(
    await createMapper(root, ["main.jsx", "app.css"], ["index.html"], {
      react: true,
      tailwind: "app.css",
    }),
  );
  const server = await createServer({
    root,
    configFile: false,
    logLevel: "error",
    plugins: [tailwind(), mapper.plugin],
    server: { hmr: false, host: "127.0.0.1", port: 0 },
  });
  t.after(async () => {
    await server.close();
    await mapper.close();
    await rm(root, { recursive: true, force: true });
  });
  await server.listen();
  const page = await openPreview(t),
    studio = await openPreview(t),
    scratch = await openPreview(t);
  const errors = [];
  for (const tab of [page, studio, scratch])
    tab.on("pageerror", (e) => errors.push(e.message));
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  await page.setViewportSize({ width: 900, height: 800 });
  await page.goto(origin + "/billing");
  await page.locator("#first").waitFor();
  const session = ok(await mapper.attach(page, origin));
  const observation = ok(await session.select({ x: 10, y: 10 })).observation;
  assert.equal(await studio.locator("dialog").count(), 0);
  let prompts = 0;
  const builds = [];
  const engine = await scopedEdits({
    file,
    dependencies: [join(root, "app.css"), join(root, "index.html")],
    resolve: instanceResolver(session, observation, {
      component: "main.jsx#Card",
      route: "/billing",
      pageOwner: "Billing",
      theme: "base",
      unknown: [],
      members: [
        "first",
        "second",
        ...Array.from({ length: 20 }, (_, i) => "row" + i),
      ],
      callers: {
        first: original.indexOf('<Card id="first"'),
        second: original.indexOf('<Card id="second"'),
      },
    }),
    async ask(review) {
      prompts++;
      return studio.evaluate(askScope, review);
    },
    async render(text, onDisk) {
      if (onDisk) assert.equal(await readFile(file, "utf8"), text);
      const result = await matrix(scratch, text);
      builds.push(result.map(({ items }) => items.map((i) => i.width)));
      return result;
    },
  });
  const prompt = () => studio.getByRole("dialog").waitFor({ timeout: 5000 });
  const cancelled = engine.begin();
  await prompt();
  assert.equal(
    await studio.getByRole("button", { name: "Entire page" }).isDisabled(),
    true,
  );
  assert.equal(
    await studio.getByRole("button", { name: "Global component" }).isDisabled(),
    true,
  );
  await studio.keyboard.press("Escape");
  assert.equal(await cancelled, null);
  assert.equal(await readFile(file, "utf8"), original);
  const second = engine.begin();
  await prompt();
  await studio.keyboard.press("Tab");
  await studio.keyboard.press("Enter");
  const handle = await second;
  assert.ok(handle);
  assert.throws(() => engine.update({ ...handle }, 1, 336), {
    code: "STALE_TARGET",
  });
  for (let i = 1; i <= 150; i++)
    engine.update(handle, i, i === 150 ? 336 : 320);
  assert.equal(prompts, 2);
  const result = await engine.commit(handle, 150);
  assert.equal(result.state, "verified");
  assert.deepEqual(engine.counts(), [1, 0]);
  await assert.rejects(engine.commit(handle, 150), { code: "STALE_TARGET" });
  const expected = original.replace("md:w-80", "md:w-[336px]");
  assert.equal(await readFile(file, "utf8"), expected);
  assert.deepEqual(
    builds[2].map((items) => items[0]),
    [256, 336, 336, 336, 384, 384],
  );
  for (const [i, items] of builds[2].entries()) {
    assert.equal(items.length, 22);
    assert.deepEqual(items.slice(1), builds[0][i].slice(1));
  }
  assert.equal((await engine.undo()).state, "verified");
  assert.equal(await readFile(file, "utf8"), original);
  assert.equal((await engine.redo()).state, "verified");
  assert.equal(await readFile(file, "utf8"), expected);
  assert.deepEqual(errors, []);
  console.log(
    "receipt",
    result.receipt,
    "samples",
    builds[2].map((items) => items.slice(0, 2)),
  );
});
test("blocked choices remain visible and pointer dismissal has no implicit approval", async (t) => {
  const studio = await openPreview(t);
  const review = {
    command: "new",
    identity: { component: "Card", slot: "root", pageOwner: "Billing" },
    range: [768, 1024],
    choices: ["instance", "page", "global"].map((scope) => ({
      scope,
      source: null,
      affected: [],
      overrides: ["other"],
      unknown: ["lazy"],
      reason: "Verification missing",
    })),
  };
  const pending = studio.evaluate(askScope, review);
  await studio.getByRole("dialog").waitFor();
  assert.equal(await studio.locator("dialog button:disabled").count(), 3);
  await studio.getByText("Cancel and inspect").click();
  assert.deepEqual(await pending, { command: "new", scope: "cancel" });
  const repeated = studio.evaluate(askScope, review);
  await studio.getByRole("dialog").waitFor();
  await studio.mouse.click(2, 2);
  assert.equal((await repeated).scope, "cancel");
});

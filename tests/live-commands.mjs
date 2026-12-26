import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fixture, studio } from "./live-support.mjs";
import { createRegistry } from "../dist/project.cjs";

const component = 'import React from "react";export function Card({padding=16}){return <article style={{padding}}>Card</article>}';
const main = 'import React from "react";import {createRoot} from "react-dom/client";import {Card} from "./Card";import "./app.css";createRoot(document.getElementById("root")).render(location.pathname==="/other"?<main><Card/></main>:<main><Card/><Card/><Card padding={8}/></main>)';
const uniqueMain = 'import React from "react";import {createRoot} from "react-dom/client";import {Card} from "./Card";import "./app.css";createRoot(document.getElementById("root")).render(<main><Card/></main>)';
const css = "main{width:400px}article{box-sizing:border-box;width:200px;min-height:48px;color:black}body{margin:8px}";

function commandRequest(request) {
  if (request.method() !== "POST" || !request.url().endsWith("/rpc")) return null;
  const data = request.postDataJSON();
  if (!Array.isArray(data) || data[0] !== "command") return null;
  return { request, tuple: data, payload: JSON.parse(data[2]) };
}
function inspectionReply(request) {
  if (request.method() !== "POST" || !request.url().endsWith("/rpc")) return null;
  const data = request.postDataJSON();
  if (!Array.isArray(data) || data[0] !== "inspection" || data[2] === "poll") return null;
  return JSON.parse(data[2]);
}
async function responseFor(app, action, act) {
  const pending = app.page.waitForResponse((response) => commandRequest(response.request())?.payload.action === action);
  await act();
  const response = await pending;
  const result = await response.json();
  assert.equal(result.ok, true, JSON.stringify(result.error));
  return result.value;
}
async function setup(t, source = main, extra = {}, selected = 1, options = {}) {
  const f = await fixture(t);
  await f.write("Card.jsx", component);
  await f.write("main.jsx", source);
  await f.write("app.css", css);
  for (const [name, text] of Object.entries(extra)) await f.write(name, text);
  const state = await mkdtemp(join(tmpdir(), "quil-command-history-"));
  t.after(() => rm(state, { recursive: true, force: true }));
  const app = await studio(t, f.root, { ...options, state });
  const commands = [];
  app.page.on("request", (request) => {
    const item = commandRequest(request);
    if (item) commands.push(item);
  });
  await app.launch();
  await app.live.getByRole("button", { name: "Edit", exact: true }).click();
  await app.frame.locator("article").nth(selected).click();
  await app.live.getByLabel("Size property").selectOption("padding");
  const read = (file = "main.jsx") => readFile(join(f.root, file), "utf8");
  const panel = app.live.getByRole("region", { name: "Live padding adjustment" });
  const field = panel.getByLabel("Live padding in pixels");
  const origin = new URL(await app.live.locator("iframe").getAttribute("src")).origin;
  const rpc = async (payload) => {
    const captured = commands[0];
    assert.ok(captured, "a real studio command establishes the session");
    return app.page.evaluate(async ({ tuple, headers, payload }) => {
      const response = await fetch("/rpc", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Quil-Version": headers.version, Authorization: headers.authorization },
        body: JSON.stringify(["command", tuple[1], JSON.stringify(payload)]),
      });
      return response.json();
    }, {
      tuple: captured.tuple,
      headers: { version: captured.request.headers()["x-quil-version"], authorization: captured.request.headers().authorization },
      payload,
    });
  };
  return { ...app, f, state, commands, panel, field, read, origin, rpc };
}
async function begin(app, scope = "This instance") {
  await app.live.getByLabel("Size property").selectOption("padding");
  const capabilities = await responseFor(app, "capabilities", () => app.button("Adjust padding live").click());
  assert.equal(capabilities.state, "available");
  assert.equal(capabilities.value, 16);
  const started = await responseFor(app, "begin", () => app.panel.getByRole("button", { name: scope, exact: true }).click());
  assert.equal(started.state, "editing", JSON.stringify(started));
  assert.equal(started.sequence, 0);
  assert.equal(started.value, 16);
  await app.field.waitFor();
  return { ...started, capabilities };
}
async function rendered(app, values) {
  const frame = app.page.frames().find((f) => f !== app.page.mainFrame() && f.url().startsWith(app.origin));
  assert.ok(frame);
  await frame.waitForFunction((expected) => {
    const nodes = [...document.querySelectorAll("article")];
    return nodes.length === expected.length && nodes.every((node, i) =>
      ["paddingTop", "paddingRight", "paddingBottom", "paddingLeft"].every((key) => getComputedStyle(node)[key] === expected[i] + "px"));
  }, values);
}
async function history(app) {
  const result = await app.rpc({ action: "history" });
  assert.equal(result.ok, true, JSON.stringify(result.error));
  assert.equal(result.value.state, "history");
  return result.value.history;
}
async function settled(app, command) {
  const end = Date.now() + 15000;
  let result;
  do {
    result = await app.rpc({ action: "status", command });
    assert.equal(result.ok, true, JSON.stringify(result.error));
    if (!["preparing", "editing", "saving", "verifying"].includes(result.value.state)) return result.value;
    await new Promise((resolve) => setTimeout(resolve, 100));
  } while (Date.now() < end);
  assert.fail("command did not settle: " + JSON.stringify(result));
}
async function assertSaved(app, command) {
  const result = await settled(app, command);
  assert.ok(["verified", "saved-unverified"].includes(result.state), JSON.stringify(result));
  assert.ok(result.receipt?.transaction);
  await app.panel.getByText(/Saved padding|Padding undone|Padding redone/).waitFor();
  return result;
}
async function reloadValues(app, path) {
  const page = await app.page.context().browser().newPage();
  try {
    await page.goto(app.origin + path);
    await page.locator("article").first().waitFor();
    return await page.locator("article").evaluateAll((nodes) => nodes.map((node) => Number.parseFloat(getComputedStyle(node).paddingTop)));
  } finally { await page.close(); }
}
async function journal(app) {
  const files = (await readdir(app.state, { recursive: true })).filter((name) => name.endsWith(".json")).sort();
  return Promise.all(files.map(async (file) => ({ file, text: await readFile(join(app.state, file), "utf8") })));
}
async function selectCurrent(app, index) {
  await app.live.getByText("Live", { exact: true }).waitFor();
  const edit = app.live.getByRole("button", { name: "Edit", exact: true });
  if (await edit.count()) await edit.click();
  await app.frame.locator("article").nth(index).click();
}

test("M06 page padding uses 150 absolute input updates, one commit, scoped reload and exact undo/redo", { timeout: 180000 }, async (t) => {
  const app = await setup(t);
  const started = await begin(app, "This page");
  for (let i = 0; i < 149; i++) await app.field.press(i % 2 ? "ArrowDown" : "ArrowUp");
  await app.field.fill("24");
  await rendered(app, [16, 24, 8]);
  assert.equal(await app.read(), main);
  assert.equal(await app.read("Card.jsx"), component);
  assert.deepEqual(await reloadValues(app, "/other"), [16]);
  await app.panel.getByText("View source change", { exact: true }).click();
  await app.panel.locator("pre").filter({ hasText: "24" }).waitFor();
  assert.match(await app.panel.locator("pre").innerText(), /24/);
  assert.deepEqual(await history(app), { undo: 0, redo: 0 });

  await app.field.press("Enter");
  const saved = await assertSaved(app, started.command);
  const expected = main.replace("<Card/><Card/>", "<Card padding={24}/><Card padding={24}/>");
  assert.equal(await app.read(), expected);
  assert.equal(await app.read("Card.jsx"), component);
  assert.deepEqual(await reloadValues(app, "/"), [24, 24, 8]);
  assert.deepEqual(await reloadValues(app, "/other"), [16]);
  assert.deepEqual(await history(app), { undo: 1, redo: 0 });
  const commits = app.commands.filter((item) => item.payload.action === "commit");
  assert.equal(commits.length, 1);
  assert.equal(commits[0].payload.command, started.command);
  assert.ok(commits[0].payload.sequence > 0);
  const repeated = await app.rpc(commits[0].payload);
  assert.equal(repeated.ok, true);
  assert.equal(repeated.value.receipt.transaction, saved.receipt.transaction);
  assert.deepEqual(await history(app), { undo: 1, redo: 0 });
  assert.equal(await app.read(), expected);

  const undo = await responseFor(app, "undo", () => app.button("Undo padding adjustment").click());
  const undone = await settled(app, undo.command);
  assert.ok(["verified", "saved-unverified"].includes(undone.state), JSON.stringify(undone));
  assert.equal(await app.read(), main);
  assert.equal(await app.read("Card.jsx"), component);
  assert.deepEqual(await reloadValues(app, "/"), [16, 16, 8]);
  assert.deepEqual(await history(app), { undo: 0, redo: 1 });
  const redo = await responseFor(app, "redo", () => app.button("Redo padding adjustment").click());
  const redone = await settled(app, redo.command);
  assert.ok(["verified", "saved-unverified"].includes(redone.state), JSON.stringify(redone));
  assert.equal(await app.read(), expected);
  assert.deepEqual(await reloadValues(app, "/"), [24, 24, 8]);
  assert.deepEqual(await reloadValues(app, "/other"), [16]);
  assert.deepEqual(await history(app), { undo: 1, redo: 0 });
  assert.deepEqual(app.errors, []);
});

test("M06 CSS Module padding offers only its proven shared scope and preserves an explicit override", { timeout: 90000 }, async (t) => {
  const source = 'import React from "react";import {createRoot} from "react-dom/client";import s from "./card.module.css";import "./app.css";createRoot(document.getElementById("root")).render(location.pathname==="/other"?<main><article className={s.card}>Card</article></main>:<main><article className={s.card}>Card</article><article className={s.card}>Card</article><article className={s.card+" "+s.compact}>Compact</article></main>)';
  const styles = ".card {padding:16px;color:black}\n.compact {padding:8px}";
  const app = await setup(t, source, { "card.module.css": styles });
  const started = await begin(app, "Across the product");
  assert.equal(started.scope, "global");
  assert.deepEqual(started.capabilities.scopes, ["global"]);
  await app.field.fill("24");
  await rendered(app, [16, 24, 8]);
  assert.equal(await app.read("card.module.css"), styles);
  await app.panel.getByRole("button", { name: "Apply padding", exact: true }).click();
  await assertSaved(app, started.command);
  assert.equal(await app.read("card.module.css"), styles.replace("16px", "24px"));
  assert.equal(await app.read(), source);
  assert.deepEqual(await reloadValues(app, "/"), [24, 24, 8]);
  assert.deepEqual(await reloadValues(app, "/other"), [24]);
  const undo = await responseFor(app, "undo", () => app.button("Undo padding adjustment").click());
  const undone = await settled(app, undo.command);
  assert.ok(["verified", "saved-unverified"].includes(undone.state), JSON.stringify(undone));
  assert.equal(await app.read("card.module.css"), styles);
  assert.equal(await app.read(), source);
  assert.deepEqual(await reloadValues(app, "/"), [16, 16, 8]);
  assert.deepEqual(app.errors, []);
});

for (const change of ["selection", "Interact mode", "route"]) test(`M06 history recovery preserves an explicit change of ${change}`, { timeout: 90000 }, async (t) => {
  const app = await setup(t);
  const started = await begin(app);
  await app.field.fill("24");
  await rendered(app, [16, 24, 8]);
  await app.panel.getByRole("button", { name: "Apply padding", exact: true }).click();
  await assertSaved(app, started.command);
  const expected = main.replace("<Card/><Card/>", "<Card/><Card padding={24}/>");
  assert.equal(await app.read(), expected);
  await rendered(app, [16, 24, 8]);
  await app.live.getByText("Live", { exact: true }).waitFor();
  const savedEvents = await journal(app);
  assert.equal(savedEvents.length, 1);

  const properties = app.live.getByRole("complementary", { name: "Properties" });
  const selectedPadding = properties.locator("dl > div").filter({
    has: app.page.locator("dt").filter({ hasText: /^padding-top$/ }),
  }).locator("dd");
  // Each case starts with its own saved command. A prior user action must not
  // retire the recovery ticket before the guard under test is exercised.
  if (change === "selection") {
    await selectCurrent(app, 2);
    await properties.getByText("Spacing", { exact: true }).click();
    await selectedPadding.filter({ hasText: /^8px$/ }).waitFor();
  } else if (change === "Interact mode") {
    const edit = app.live.getByRole("button", { name: "Edit", exact: true });
    if (await edit.count()) await edit.click();
    await app.live.getByRole("button", { name: "Interact", exact: true }).click();
    await edit.waitFor();
  } else {
    const navigated = app.page.waitForEvent("framenavigated", (frame) => frame.url() === app.origin + "/other");
    await app.live.getByLabel("Local route").fill("/other");
    await app.live.getByRole("button", { name: "Go", exact: true }).click();
    await navigated;
    await rendered(app, [16]);
    await app.live.getByText("Live", { exact: true }).waitFor();
  }
  const undo = await responseFor(app, "undo", () => app.button("Undo padding adjustment").click());
  const rejected = await settled(app, undo.command);
  assert.equal(rejected.state, "rejected", JSON.stringify(rejected));
  assert.equal(rejected.error.code, change === "selection" ? "HISTORY_CONFLICT" : "STALE_TARGET", JSON.stringify(rejected));
  if (change === "selection") assert.equal(await selectedPadding.innerText(), "8px");
  else {
    assert.equal(await app.live.getByRole("button", { name: "Edit", exact: true }).count(), 1);
    assert.equal(await properties.count(), 0);
  }
  if (change === "route") assert.equal(await app.live.getByLabel("Local route").inputValue(), "/other");
  assert.equal(await app.read(), expected);
  assert.equal(await app.read("Card.jsx"), component);
  assert.deepEqual(await journal(app), savedEvents);
  assert.deepEqual(await history(app), { undo: 1, redo: 0 });
  assert.equal(app.commands.filter((item) => item.payload.action === "commit").length, 1);
  assert.equal(app.commands.filter((item) => item.payload.action === "undo").length, 1);
  assert.deepEqual(app.errors, []);
});

test("M06 React global padding preserves explicit overrides across routes and round-trips undo/redo", { timeout: 120000 }, async (t) => {
  const app = await setup(t);
  const started = await begin(app, "Across the product");
  assert.equal(started.scope, "global");
  await app.field.fill("24");
  await rendered(app, [16, 24, 8]);
  assert.equal(await app.read(), main);
  assert.equal(await app.read("Card.jsx"), component);
  assert.deepEqual(await reloadValues(app, "/other"), [16]);
  await app.panel.getByRole("button", { name: "Apply padding", exact: true }).click();
  const saved = await assertSaved(app, started.command);
  assert.equal(saved.state, "saved-unverified");
  assert.equal(saved.check, undefined, "a repeated source site cannot establish unique render evidence");
  const expected = component.replace("padding=16", "padding=24");
  assert.equal(await app.read("Card.jsx"), expected);
  assert.equal(await app.read(), main);
  assert.deepEqual(await reloadValues(app, "/"), [24, 24, 8]);
  assert.deepEqual(await reloadValues(app, "/other"), [24]);
  assert.deepEqual(await history(app), { undo: 1, redo: 0 });
  assert.equal((await journal(app)).length, 1);

  await rendered(app, [24, 24, 8]);
  await selectCurrent(app, 1);
  const undo = await responseFor(app, "undo", () => app.button("Undo padding adjustment").click());
  assert.equal((await settled(app, undo.command)).state, "saved-unverified");
  assert.equal(await app.read("Card.jsx"), component);
  assert.equal(await app.read(), main);
  assert.deepEqual(await reloadValues(app, "/"), [16, 16, 8]);
  assert.deepEqual(await reloadValues(app, "/other"), [16]);
  assert.deepEqual(await history(app), { undo: 0, redo: 1 });

  await rendered(app, [16, 16, 8]);
  await selectCurrent(app, 1);
  const redo = await responseFor(app, "redo", () => app.button("Redo padding adjustment").click());
  assert.equal((await settled(app, redo.command)).state, "saved-unverified");
  assert.equal(await app.read("Card.jsx"), expected);
  assert.equal(await app.read(), main);
  assert.deepEqual(await reloadValues(app, "/"), [24, 24, 8]);
  assert.deepEqual(await reloadValues(app, "/other"), [24]);
  assert.deepEqual(await history(app), { undo: 1, redo: 0 });
  assert.equal((await journal(app)).length, 3);
  assert.equal(app.commands.filter((item) => item.payload.action === "commit").length, 1);
  assert.deepEqual(app.errors, []);
});

test("M06 a unique mounted source target is verified against the actual rebuilt browser", { timeout: 90000 }, async (t) => {
  const app = await setup(t, uniqueMain, {}, 0);
  const started = await begin(app, "Across the product");
  await app.field.fill("24");
  await rendered(app, [24]);
  assert.equal(await app.read("Card.jsx"), component);
  assert.equal(await app.frame.locator("body").evaluate(() => document.adoptedStyleSheets.length), 1);
  await app.panel.getByRole("button", { name: "Apply padding", exact: true }).click();
  const saved = await assertSaved(app, started.command);
  assert.equal(saved.state, "verified", JSON.stringify(saved));
  assert.equal(saved.verification, "matched");
  assert.equal(saved.check?.revision, saved.receipt.after.revision);
  assert.equal(saved.check?.file, saved.receipt.after.file);
  assert.equal(saved.check?.value, 24);
  assert.equal(await app.frame.locator("body").evaluate(() => document.adoptedStyleSheets.length), 0);
  await app.panel.getByText("Saved padding · Live value matches", { exact: true }).waitFor();
  assert.equal(await app.read("Card.jsx"), component.replace("padding=16", "padding=24"));
  assert.equal(await app.read(), uniqueMain);
  assert.deepEqual(await reloadValues(app, "/"), [24]);
  assert.deepEqual(await history(app), { undo: 1, redo: 0 });
  const events = await journal(app);
  assert.equal(events.length, 1);
  assert.match(events[0].file, /-saved\.json$/);
  assert.equal(JSON.parse(events[0].text).change, saved.receipt.transaction);
  assert.equal(app.commands.filter((item) => item.payload.action === "commit").length, 1);
  assert.deepEqual(app.errors, []);
});

test("M06 unavailable render evidence preserves a saved receipt and read-only retry verifies without another write", { timeout: 120000 }, async (t) => {
  const app = await setup(t, uniqueMain, {}, 0);
  const started = await begin(app, "Across the product");
  await app.field.fill("24");
  await rendered(app, [24]);
  const expected = component.replace("padding=16", "padding=24");
  let unavailable = true, requestId, dropped = false, savedAtVerification;
  await app.page.route("**/rpc", async (route) => {
    const request = route.request();
    const tuple = request.postDataJSON();
    if (unavailable && tuple[0] === "inspection" && tuple[2] === "poll") {
      const response = await route.fetch();
      const data = await response.json();
      if (unavailable && data.ok && data.value?.tool === "command_verify") {
        requestId = data.value.request;
        savedAtVerification = await journal(app);
        assert.equal(savedAtVerification.length, 1);
        assert.match(savedAtVerification[0].file, /-saved\.json$/);
        const event = JSON.parse(savedAtVerification[0].text);
        assert.equal(event.liveCommand.command, started.command);
        assert.equal(event.after, data.value.check.revision);
        assert.equal(await app.read("Card.jsx"), expected);
      }
      await route.fulfill({ response });
    } else if (unavailable && requestId && inspectionReply(request)?.request === requestId) {
      // Withhold the actual render reply before it reaches the host. The
      // source transaction above is already durable; only evidence is lost.
      dropped = true;
      await route.abort("failed");
    } else await route.continue();
  });
  await app.panel.getByRole("button", { name: "Apply padding", exact: true }).click();
  const saved = await assertSaved(app, started.command);
  assert.equal(dropped, true, "the real command render reply was withheld");
  assert.equal(saved.state, "saved-unverified", JSON.stringify(saved));
  assert.equal(saved.verification, "unverified");
  assert.equal(saved.check?.value, 24);
  assert.equal(saved.check?.revision, saved.receipt.after.revision);
  assert.deepEqual(saved.history, { undo: 1, redo: 0 });
  await app.panel.getByText("Saved padding · Render unverified", { exact: true }).waitFor();
  const known = await app.rpc({ action: "status", command: started.command });
  assert.equal(known.ok, true);
  assert.equal(known.value.state, "saved-unverified");
  assert.equal(known.value.receipt.transaction, saved.receipt.transaction);
  assert.equal(JSON.parse(savedAtVerification[0].text).change, saved.receipt.transaction);
  assert.equal(await app.read("Card.jsx"), expected);
  assert.equal(await app.read(), uniqueMain);
  assert.deepEqual(await journal(app), savedAtVerification);
  assert.equal(await app.frame.locator("body").evaluate(() => document.adoptedStyleSheets.length), 0);

  unavailable = false;
  await rendered(app, [24]);
  await app.live.getByText("Live", { exact: true }).waitFor();
  const verified = await responseFor(app, "verifyAgain", () => app.panel.getByRole("button", { name: "Verify padding again", exact: true }).click());
  assert.equal(verified.state, "verified", JSON.stringify(verified));
  assert.equal(verified.verification, "matched");
  assert.deepEqual(verified.receipt, saved.receipt);
  assert.deepEqual(verified.history, { undo: 1, redo: 0 });
  await app.panel.getByText("Saved padding · Live value matches", { exact: true }).waitFor();
  assert.equal(await app.read("Card.jsx"), expected);
  assert.equal(await app.read(), uniqueMain);
  assert.deepEqual(await journal(app), savedAtVerification);
  assert.equal(await app.frame.locator("body").evaluate(() => document.adoptedStyleSheets.length), 0);
  assert.equal(app.commands.filter((item) => item.payload.action === "begin").length, 1);
  assert.equal(app.commands.filter((item) => item.payload.action === "commit").length, 1);
  assert.equal(app.commands.filter((item) => item.payload.action === "verifyAgain").length, 1);
  assert.deepEqual(app.errors, []);
});

for (const [kind, zoom] of [["scrubber", 1], ["handle", 1], ["handle", 0.5]]) {
  test(`M06 ${kind} at ${zoom * 100}% previews 16 to 24 and persists only its instance`, { timeout: 90000 }, async (t) => {
    const app = await setup(t);
    await app.live.getByLabel("Canvas zoom").selectOption(String(zoom));
    const started = await begin(app);
    const control = app.page.getByRole("slider", { name: kind === "handle" ? "Padding handle" : "Padding scrubber", exact: true });
    await control.waitFor();
    const box = await control.boundingBox();
    assert.ok(box);
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await app.page.mouse.move(x, y);
    await app.page.mouse.down();
    await app.page.mouse.move(x + (kind === "scrubber" ? 8 : 0), y + (kind === "handle" ? 8 * zoom : 0), { steps: 8 });
    await rendered(app, [16, 24, 8]);
    assert.equal(await app.read(), main);
    assert.equal(await app.read("Card.jsx"), component);
    let releaseCommit;
    let commitRequested;
    const releasedAt = await control.boundingBox();
    if (kind === "handle") {
      const gate = new Promise((resolve) => { releaseCommit = resolve; });
      t.after(() => releaseCommit());
      await app.page.route("**/rpc", async (route) => {
        if (commandRequest(route.request())?.payload.action === "commit") await gate;
        await route.continue();
      });
      commitRequested = app.page.waitForRequest((request) => commandRequest(request)?.payload.action === "commit");
    }
    await app.page.mouse.up();
    if (commitRequested) {
      await commitRequested;
      await app.page.waitForFunction(() => document.querySelector('[aria-label="Padding handle"]')?.matches(":disabled"));
      const retained = await control.boundingBox();
      assert.ok(retained && releasedAt);
      for (const key of ["x", "y", "width", "height"]) assert.ok(Math.abs(retained[key] - releasedAt[key]) < 0.25, key + " moved during completion");
      assert.equal(await control.evaluate((node) => getComputedStyle(node).pointerEvents), "auto");
      assert.equal(await app.frame.locator("article").nth(1).evaluate((node) => node.matches(":scope:hover")), false);
      releaseCommit();
    }
    await assertSaved(app, started.command);
    assert.equal(await app.read(), main.replace("<Card/><Card/>", "<Card/><Card padding={24}/>"));
    assert.equal(await app.read("Card.jsx"), component);
    assert.deepEqual(await reloadValues(app, "/"), [16, 24, 8]);
    assert.deepEqual(await reloadValues(app, "/other"), [16]);
    assert.equal(app.commands.filter((item) => item.payload.action === "commit").length, 1);
    assert.deepEqual(await history(app), { undo: 1, redo: 0 });
    assert.deepEqual(app.errors, []);
  });
}

test("M06 Escape, pointer cancellation, lost capture and a no-op preserve source and history", { timeout: 180000 }, async (t) => {
  const app = await setup(t);
  for (const cancel of ["Escape", "pointercancel", "lostcapture"]) {
    const started = await begin(app);
    if (cancel === "Escape") {
      await app.field.fill("24");
      await rendered(app, [16, 24, 8]);
      await app.field.press("Escape");
    } else {
      const control = app.page.getByRole("slider", { name: "Padding scrubber", exact: true });
      await control.evaluate((node) => node.addEventListener("pointerdown", (event) => { window.testPaddingPointer = event.pointerId; }, { once: true }));
      const box = await control.boundingBox();
      assert.ok(box);
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      await app.page.mouse.move(x, y);
      await app.page.mouse.down();
      await app.page.mouse.move(x + 8, y);
      await rendered(app, [16, 24, 8]);
      if (cancel === "pointercancel") {
        await control.evaluate((node) => node.dispatchEvent(new PointerEvent("pointercancel", { pointerId: window.testPaddingPointer, bubbles: true })));
      } else {
        await control.evaluate((node) => node.releasePointerCapture(window.testPaddingPointer));
        await app.page.mouse.move(x + 9, y);
      }
      await app.panel.getByText("Padding adjustment cancelled", { exact: true }).waitFor();
      await app.page.mouse.up();
    }
    await app.panel.getByText("Padding adjustment cancelled", { exact: true }).waitFor();
    await rendered(app, [16, 16, 8]);
    const result = await settled(app, started.command);
    assert.equal(result.state, "unchanged");
    assert.equal(result.reason, "cancel");
    assert.equal(await app.read(), main);
    assert.equal(await app.read("Card.jsx"), component);
    assert.deepEqual(await history(app), { undo: 0, redo: 0 });
  }
  const started = await begin(app);
  await app.panel.getByRole("button", { name: "Apply padding", exact: true }).click();
  await app.panel.getByText("Padding unchanged", { exact: true }).waitFor();
  const noOp = await settled(app, started.command);
  assert.equal(noOp.state, "unchanged");
  assert.equal(noOp.reason, "no-op");
  assert.equal(await app.read(), main);
  assert.deepEqual(await history(app), { undo: 0, redo: 0 });
  assert.deepEqual(app.errors, []);
});

test("M06 cancellation during preview preparation ignores a late begin response", { timeout: 90000 }, async (t) => {
  const app = await setup(t);
  let release, announce;
  const gate = new Promise((resolve) => { release = resolve; });
  const held = new Promise((resolve) => { announce = resolve; });
  t.after(() => release());
  await app.page.route("**/rpc", async (route) => {
    const item = commandRequest(route.request());
    if (item?.payload.action !== "begin") return route.continue();
    const response = await route.fetch();
    const result = await response.json();
    announce(result);
    await gate;
    await route.fulfill({ response });
  });
  const capabilities = await responseFor(app, "capabilities", () => app.button("Adjust padding live").click());
  assert.equal(capabilities.state, "available");
  await app.panel.getByRole("button", { name: "This instance", exact: true }).click();
  const beginReply = await held;
  assert.equal(beginReply.ok, true);
  assert.equal(beginReply.value.state, "editing");
  await app.panel.getByText("Preparing live padding…", { exact: true }).waitFor();
  assert.equal(await app.field.count(), 0);
  await app.panel.getByRole("button", { name: "Cancel padding adjustment", exact: true }).click();
  await app.panel.getByText("Padding adjustment cancelled", { exact: true }).waitFor();
  const cancelled = await settled(app, beginReply.value.command);
  assert.equal(cancelled.state, "unchanged");
  assert.equal(cancelled.reason, "cancel");
  const lateResponse = app.page.waitForResponse((response) => commandRequest(response.request())?.payload.action === "begin");
  release();
  await (await lateResponse).finished();
  await app.page.evaluate(() => new Promise(requestAnimationFrame));
  assert.equal(await app.panel.getAttribute("data-state"), "unchanged");
  assert.equal(await app.field.count(), 0);
  await rendered(app, [16, 16, 8]);
  assert.equal(await app.read(), main);
  assert.equal(await app.read("Card.jsx"), component);
  assert.deepEqual(await history(app), { undo: 0, redo: 0 });
  assert.equal(app.commands.filter((item) => item.payload.action === "begin").length, 1);
  assert.equal(app.commands.filter((item) => item.payload.action === "commit").length, 0);
  assert.deepEqual(app.errors, []);
});

test("M06 a lost restoration acknowledgement stays locked until cancellation is confirmed", { timeout: 90000 }, async (t) => {
  const app = await setup(t);
  const started = await begin(app);
  await app.field.fill("24");
  await rendered(app, [16, 24, 8]);
  let dropCleanupReplies = true, dropped = 0;
  await app.page.route("**/rpc", async (route) => {
    const reply = inspectionReply(route.request());
    if (dropCleanupReplies && reply?.value?.action === "cancel" && reply.value.command === started.command) {
      dropped++;
      await route.abort("failed");
    } else await route.continue();
  });
  await app.panel.getByRole("button", { name: "Cancel padding adjustment", exact: true }).click();
  await app.panel.getByText("Padding restoration is unconfirmed. Retry restoring before continuing.", { exact: true }).waitFor();
  const rejected = await settled(app, started.command);
  assert.ok(dropped > 0);
  assert.equal(rejected.state, "rejected");
  assert.equal(rejected.error.code, "RESET_FAILED");
  assert.equal(await app.button("Adjust padding live").count(), 0);
  assert.equal(await app.panel.getByText(/Saved padding/).count(), 0);
  await app.panel.getByText("Requested padding: 24px. Your desired value is retained.", { exact: true }).waitFor();
  dropCleanupReplies = false;
  await app.panel.getByRole("button", { name: "Retry restoring padding", exact: true }).click();
  await app.panel.getByText("Padding adjustment cancelled", { exact: true }).waitFor();
  const cancelled = await settled(app, started.command);
  assert.equal(cancelled.state, "unchanged");
  assert.equal(cancelled.reason, "cancel");
  await rendered(app, [16, 16, 8]);
  assert.equal(await app.read(), main);
  assert.equal(await app.read("Card.jsx"), component);
  assert.deepEqual(await history(app), { undo: 0, redo: 0 });
  assert.equal(app.commands.filter((item) => item.payload.action === "begin").length, 1);
  assert.equal(app.commands.filter((item) => item.payload.action === "commit").length, 0);
  assert.equal(app.commands.filter((item) => item.payload.action === "cancel").length, 2);
  assert.deepEqual(app.errors, []);
});

test("M06 host shutdown acknowledges draft cleanup before closing the transport", { timeout: 90000 }, async (t) => {
  const app = await setup(t);
  const started = await begin(app);
  await app.field.fill("24");
  await rendered(app, [16, 24, 8]);
  assert.equal(await app.frame.locator("body").evaluate(() => document.adoptedStyleSheets.length), 1);
  assert.deepEqual(await history(app), { undo: 0, redo: 0 });
  const acknowledgement = app.page.waitForResponse((response) => {
    const reply = inspectionReply(response.request());
    return reply?.value?.action === "cancel" && reply.value.command === started.command;
  });
  const stopped = app.runtime.stop();
  assert.equal((await acknowledgement).status(), 200);
  await stopped;
  // Inspect immediately after shutdown. A watchdog cleanup several seconds
  // later cannot satisfy the acknowledged restoration above.
  assert.equal(await app.frame.locator("body").evaluate(() => document.adoptedStyleSheets.length), 0);
  assert.deepEqual(await app.frame.locator("article").evaluateAll((nodes) => nodes.map((node) => Number.parseFloat(getComputedStyle(node).paddingTop))), [16, 16, 8]);
  assert.equal(await app.read(), main);
  assert.equal(await app.read("Card.jsx"), component);
  assert.deepEqual((await readdir(app.state, { recursive: true })).filter((name) => name.endsWith(".json")), []);
  assert.equal(app.commands.filter((item) => item.payload.action === "commit").length, 0);
  assert.deepEqual(app.errors, []);
});

test("M06 a changed parent rejects a draft and retains its desired value without a write", { timeout: 90000 }, async (t) => {
  const app = await setup(t);
  const started = await begin(app);
  await app.field.fill("24");
  await rendered(app, [16, 24, 8]);
  await app.frame.locator("main").evaluate((node) => { node.style.width = "180px"; });
  await app.panel.getByRole("button", { name: "Apply padding", exact: true }).click();
  await app.panel.getByRole("alert").waitFor();
  const result = await settled(app, started.command);
  assert.equal(result.state, "rejected", JSON.stringify(result));
  assert.equal(result.error.code, "STALE_TARGET");
  assert.ok(result.error.nextAction);
  assert.equal(result.value, 24);
  await app.panel.getByText("Requested padding: 24px. Your desired value is retained.", { exact: true }).waitFor();
  assert.equal(await app.frame.locator("main").evaluate((node) => node.style.width), "180px");
  assert.equal(await app.read(), main);
  assert.equal(await app.read("Card.jsx"), component);
  assert.deepEqual(await history(app), { undo: 0, redo: 0 });
  assert.deepEqual(app.errors, []);
});

test("M06 an external source change survives draft invalidation and creates no history entry", { timeout: 90000 }, async (t) => {
  const app = await setup(t);
  const started = await begin(app);
  await app.field.fill("24");
  await rendered(app, [16, 24, 8]);
  const external = main + "\n// external work must survive";
  await app.f.write("main.jsx", external);
  await app.panel.getByRole("alert").waitFor();
  const result = await settled(app, started.command);
  assert.ok(["rejected", "unchanged"].includes(result.state), JSON.stringify(result));
  assert.equal(await app.read(), external);
  assert.equal(await app.read("Card.jsx"), component);
  assert.deepEqual(await history(app), { undo: 0, redo: 0 });
  assert.equal(await app.panel.getByText(/Requested padding: 24px/).count(), 1);
  assert.equal(await app.panel.getByText(/Saved padding/).count(), 0);
  assert.deepEqual(app.errors, []);
});

test("M06 a lost commit reply recovers the original receipt without another commit", { timeout: 120000 }, async (t) => {
  const app = await setup(t);
  const started = await begin(app);
  await app.field.fill("24");
  await rendered(app, [16, 24, 8]);
  let dropped = false, receipt;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  t.after(() => release());
  await app.page.route("**/rpc", async (route) => {
    const item = commandRequest(route.request());
    if (item?.payload.action === "commit" && !dropped) {
      dropped = true;
      const response = await route.fetch();
      const result = await response.json();
      assert.equal(result.ok, true);
      assert.ok(["verified", "saved-unverified"].includes(result.value.state), JSON.stringify(result));
      receipt = result.value.receipt;
      await route.abort("failed");
    } else if (item?.payload.action === "status" && dropped) {
      await gate;
      await route.continue();
    } else await route.continue();
  });
  await app.panel.getByRole("button", { name: "Apply padding", exact: true }).click();
  await app.panel.getByText("Adjustment outcome unknown. Check status before continuing.", { exact: true }).waitFor();
  assert.equal(await app.read(), main.replace("<Card/><Card/>", "<Card/><Card padding={24}/>"));
  assert.equal(app.commands.filter((item) => item.payload.action === "commit").length, 1);
  await app.panel.getByRole("button", { name: "Check padding status", exact: true }).click();
  release();
  const recovered = await assertSaved(app, started.command);
  assert.equal(recovered.receipt.transaction, receipt.transaction);
  assert.deepEqual(await history(app), { undo: 1, redo: 0 });
  assert.equal(app.commands.filter((item) => item.payload.action === "commit").length, 1);
  assert.equal(app.commands.filter((item) => item.payload.action === "begin").length, 1);
  await app.page.unroute("**/rpc");
  const undo = await responseFor(app, "undo", () => app.button("Undo padding adjustment").click());
  const undone = await settled(app, undo.command);
  assert.ok(["verified", "saved-unverified"].includes(undone.state), JSON.stringify(undone));
  assert.equal(await app.read(), main);
  const redo = await responseFor(app, "redo", () => app.button("Redo padding adjustment").click());
  const redone = await settled(app, redo.command);
  assert.ok(["verified", "saved-unverified"].includes(redone.state), JSON.stringify(redone));
  assert.equal(await app.read(), main.replace("<Card/><Card/>", "<Card/><Card padding={24}/>"));
  assert.deepEqual(app.errors, []);
});


// Exercise the actual local-host lock, not just a delayed browser response.
// A mode change must still revoke history restoration when a catalog read
// happens to overlap the user's undo request.
test("M06 Interact mode refusal survives an overlapping background rescan without a spurious BUSY", { timeout: 90000 }, async t => {
  const registry = createRegistry();
  const rescan = registry.port.rescan;
  let armed;
  registry.port.rescan = async (...args) => {
    const gate = armed;
    if (gate) {
      armed = undefined;
      gate.entered.resolve();
      await gate.release.promise;
    }
    return rescan(...args);
  };
  const app = await setup(t, main, {}, 1, { registry });
  const started = await begin(app);
  await app.field.fill("24");
  await rendered(app, [16, 24, 8]);
  await app.panel.getByRole("button", {name:"Apply padding", exact:true}).click();
  const saved = await assertSaved(app, started.command);
  await rendered(app, [16, 24, 8]);
  await app.live.getByText("Live", {exact:true}).waitFor();
  const edit = app.live.getByRole("button", {name:"Edit", exact:true});
  if (await edit.count()) await edit.click();
  await app.live.getByRole("button", {name:"Interact", exact:true}).click();
  await edit.waitFor();
  const expected = main.replace("<Card/><Card/>", "<Card/><Card padding={24}/>");
  const events = await journal(app);
  assert.equal(events.length, 1);
  const gate = {entered:Promise.withResolvers(), release:Promise.withResolvers()};
  armed = gate;
  const headers = app.commands[0].request.headers();
  // Retry only an explicit pre-dispatch BUSY for this read-only test setup.
  // The undo itself is sent once and must receive a command result.
  const background = app.page.evaluate(async ({project, version, authorization}) => {
    for (let i=0;i<30;i++) {
      const response = await fetch("/rpc", {
        method:"POST",
        headers:{"Content-Type":"application/json","X-Quil-Version":version,Authorization:authorization},
        body:JSON.stringify(["rescan",project]),
      });
      const result = await response.json();
      if (result.ok || result.error?.code !== "BUSY") return result;
      await new Promise(resolve=>setTimeout(resolve,50));
    }
    throw Error("Could not start the background read");
  }, {project:saved.receipt.project, version:headers["x-quil-version"], authorization:headers.authorization})
    .then(value=>({value}), error=>({error}));
  let undoResult;
  try {
    await Promise.race([gate.entered.promise, background.then(result=>{
      throw result.error ?? Error("Background rescan finished before the gate: "+JSON.stringify(result.value));
    })]);
    const sent = app.page.waitForRequest(request=>commandRequest(request)?.payload.action==="undo");
    const reply = responseFor(app,"undo",()=>app.button("Undo padding adjustment").click())
      .then(value=>({value}),error=>({error}));
    await sent;
    const waiting = Symbol("waiting");
    const early = await Promise.race([reply,new Promise(resolve=>setTimeout(()=>resolve(waiting),150))]);
    gate.release.resolve();
    undoResult = await reply;
    assert.equal(early,waiting,"undo must wait for the read instead of reporting BUSY");
  } finally {
    gate.release.resolve();
    armed = undefined;
  }
  if (undoResult.error) throw undoResult.error;
  const completed = await settled(app,undoResult.value.command);
  assert.equal(completed.state,"rejected",JSON.stringify(completed));
  assert.equal(completed.error.code,"STALE_TARGET",JSON.stringify(completed));
  assert.equal(await edit.count(),1);
  assert.equal(await app.read(),expected);
  assert.equal(await app.read("Card.jsx"),component);
  assert.deepEqual(await journal(app),events);
  assert.deepEqual(await history(app),{undo:1,redo:0});
  assert.equal(app.commands.filter(item=>item.payload.action==="undo").length,1);
  assert.deepEqual(app.errors,[]);
  const indexed=await background;
  if(indexed.error)throw indexed.error;
  assert.equal(indexed.value.ok,true,JSON.stringify(indexed.value));
});


// M07b runs against a real independently served React app, not a mock of the
// command host. Fixed grid tracks isolate each authored element's geometry.
const sizingMain = 'import React from "react";import {createRoot} from "react-dom/client";import "./app.css";createRoot(document.getElementById("root")).render(<main style={{display:"grid",gridTemplateColumns:"190px 190px",alignItems:"start",gap:12}}><article style={{width:160,height:96,borderRadius:8,padding:16}}>One</article><article style={{width:140,height:80,borderRadius:4,padding:8}}>Two</article></main>)';
const sizing = [
  {property:"width",name:"width",key:"width",source:"width",initial:160,next:168,sibling:140},
  {property:"height",name:"height",key:"height",source:"height",initial:96,next:104,sibling:80},
  {property:"border-radius",name:"radius",key:"borderTopLeftRadius",source:"borderRadius",initial:8,next:12,sibling:4},
];
async function openSizing(app, item) {
  await selectCurrent(app,0);
  await app.live.getByLabel("Size property").selectOption(item.property);
  const available = await responseFor(app,"capabilities",()=>app.button("Adjust "+item.name+" live").click());
  assert.equal(available.state,"available",JSON.stringify(available));
  assert.equal(available.property,item.property);
  assert.equal(available.value,item.initial);
  const panel = app.live.getByRole("region",{name:"Live "+item.name+" adjustment"});
  const started = await responseFor(app,"begin",()=>panel.getByRole("button",{name:"This instance",exact:true}).click());
  assert.equal(started.state,"editing",JSON.stringify(started));
  assert.equal(started.property,item.property);
  const field = panel.getByLabel("Live "+item.name+" in pixels");
  await field.waitFor();
  return {panel,field,started};
}
async function sizingRendered(app,item,value) {
  const frame=app.page.frames().find(f=>f!==app.page.mainFrame()&&f.url().startsWith(app.origin));
  assert.ok(frame);
  await frame.waitForFunction(({property,value,sibling})=>{
    const nodes=[...document.querySelectorAll("article")];
    return nodes.length===2 && getComputedStyle(nodes[0]).getPropertyValue(property)===value+"px" &&
      getComputedStyle(nodes[1]).getPropertyValue(property)===sibling+"px";
  },{property:item.property,value,sibling:item.sibling});
}
async function reloadSizing(app,item,value) {
  const page=await app.page.context().browser().newPage();
  try {
    await page.goto(app.origin+"/");
    await page.locator("article").first().waitFor();
    assert.deepEqual(await page.locator("article").evaluateAll((nodes,property)=>nodes.map(node=>getComputedStyle(node).getPropertyValue(property)),item.property),[value+"px",item.sibling+"px"]);
  } finally { await page.close(); }
}
async function sizingHistory(app,action,item,expected) {
  await selectCurrent(app,0);
  const label=action==="undo"?"Undo ":"Redo ";
  const reply=await responseFor(app,action,()=>app.button(label+item.name+" adjustment").click());
  const result=await settled(app,reply.command);
  assert.equal(result.state,"verified",JSON.stringify(result));
  assert.equal(result.property,item.property);
  assert.equal(result.check.property,item.property);
  assert.equal(await app.read(),expected);
  await reloadSizing(app,item,action==="undo"?item.initial:item.next);
}
for (const item of sizing) test("M07b "+item.name+" previews, cancels, saves once, reloads and undoes exactly", {timeout:120000},async t=>{
  const app=await setup(t,sizingMain,{},0);
  let {panel,field,started}=await openSizing(app,item);
  const scrubber=panel.getByRole("slider",{name:item.name[0].toUpperCase()+item.name.slice(1)+" scrubber"});
  await scrubber.press("ArrowRight");
  await sizingRendered(app,item,item.initial+1);
  assert.equal(await app.read(),sizingMain);
  assert.equal((await journal(app)).length,0);
  await scrubber.press("Escape");
  const cancelled=await settled(app,started.command);
  assert.equal(cancelled.state,"unchanged",JSON.stringify(cancelled));
  assert.equal(cancelled.reason,"cancel");
  await sizingRendered(app,item,item.initial);
  assert.equal(await app.read(),sizingMain);
  assert.equal((await journal(app)).length,0);

  ({panel,field,started}=await openSizing(app,item));
  await field.fill(String(item.next));
  await sizingRendered(app,item,item.next);
  assert.equal(await app.read(),sizingMain);
  await panel.getByRole("button",{name:"Apply "+item.name,exact:true}).click();
  const saved=await settled(app,started.command);
  assert.equal(saved.state,"verified",JSON.stringify(saved));
  assert.equal(saved.property,item.property);
  assert.equal(saved.check.property,item.property);
  assert.equal(saved.check.value,item.next);
  const expected=sizingMain.replace(item.source+":"+item.initial,item.source+":"+item.next);
  assert.equal(await app.read(),expected);
  assert.equal((await journal(app)).length,1);
  await reloadSizing(app,item,item.next);
  const commits=app.commands.filter(q=>q.payload.action==="commit");
  assert.equal(commits.length,1);
  const duplicate=await app.rpc(commits[0].payload);
  assert.equal(duplicate.ok,true);
  assert.equal(duplicate.value.receipt.transaction,saved.receipt.transaction);
  assert.equal((await journal(app)).length,1);
  await sizingHistory(app,"undo",item,sizingMain);
  await sizingHistory(app,"redo",item,expected);
  assert.equal((await journal(app)).length,3);
  assert.deepEqual(app.errors,[]);
});

test("M07b mixed-property history replays the correct property and exact source in LIFO order",{timeout:180000},async t=>{
  const app=await setup(t,sizingMain,{},0);
  let source=sizingMain;
  const revisions=[source];
  for (const item of sizing) {
    const {panel,field,started}=await openSizing(app,item);
    await field.fill(String(item.next));
    await sizingRendered(app,item,item.next);
    assert.equal(await app.read(),source);
    await panel.getByRole("button",{name:"Apply "+item.name,exact:true}).click();
    const saved=await settled(app,started.command);
    assert.equal(saved.state,"verified",JSON.stringify(saved));
    assert.equal(saved.property,item.property);
    source=source.replace(item.source+":"+item.initial,item.source+":"+item.next);
    assert.equal(await app.read(),source);
    revisions.push(source);
  }
  for (let i=sizing.length-1;i>=0;i--) await sizingHistory(app,"undo",sizing[i],revisions[i]);
  for (let i=0;i<sizing.length;i++) await sizingHistory(app,"redo",sizing[i],revisions[i+1]);
  assert.deepEqual(await history(app),{undo:3,redo:0,undoProperty:"border-radius"});
  assert.equal((await journal(app)).length,9);
  assert.deepEqual(app.errors,[]);
});

test("M07b a non-padding external edit during preview retains the new bytes and no history",{timeout:90000},async t=>{
  const item=sizing[0],app=await setup(t,sizingMain,{},0);
  const {field,started,panel}=await openSizing(app,item);
  await field.fill(String(item.next));
  await sizingRendered(app,item,item.next);
  const external=sizingMain+"\n// concurrent source work";
  await app.f.write("main.jsx",external);
  await panel.getByRole("alert").waitFor();
  const result=await settled(app,started.command);
  assert.ok(["rejected","unchanged"].includes(result.state),JSON.stringify(result));
  assert.equal(await app.read(),external);
  assert.deepEqual(await history(app),{undo:0,redo:0});
  assert.equal((await journal(app)).length,0);
  assert.equal(await panel.getByText(/Saved width/).count(),0);
  assert.deepEqual(app.errors,[]);
});


test("M07b a lost radius commit response and host restart preserve the original receipt and property",{timeout:150000},async t=>{
  const item=sizing[2],app=await setup(t,sizingMain,{},0);
  const {field,started,panel}=await openSizing(app,item);
  await field.fill(String(item.next));
  await sizingRendered(app,item,item.next);
  let receipt, dropped=false;
  const gate=Promise.withResolvers();
  t.after(()=>gate.resolve());
  await app.page.route("**/rpc",async route=>{
    const req=commandRequest(route.request());
    if (req?.payload.action==="commit"&&!dropped) {
      dropped=true;
      const response=await route.fetch();
      const data=await response.json();
      assert.equal(data.ok,true,JSON.stringify(data));
      assert.equal(data.value.property,item.property);
      receipt=data.value.receipt;
      await route.abort("failed");
    } else if(req?.payload.action==="status"&&dropped) {
      await gate.promise;
      await route.continue();
    } else await route.continue();
  });
  await panel.getByRole("button",{name:"Apply radius",exact:true}).click();
  await panel.getByText("Adjustment outcome unknown. Check status before continuing.",{exact:true}).waitFor();
  const expected=sizingMain.replace("borderRadius:8","borderRadius:12");
  assert.equal(await app.read(),expected);
  gate.resolve();
  const recovered=await settled(app,started.command);
  assert.equal(recovered.receipt.transaction,receipt.transaction);
  assert.equal(recovered.property,item.property);
  assert.equal(app.commands.filter(q=>q.payload.action==="commit").length,1);
  assert.equal((await journal(app)).length,1);
  await app.page.unroute("**/rpc");
  await app.page.close();
  await app.runtime.stop();

  const fresh=await studio(t,app.f.root,{state:app.state});
  const historyResponse=fresh.page.waitForResponse(r=>commandRequest(r.request())?.payload.action==="history");
  await fresh.launch();
  const historyData=await (await historyResponse).json();
  assert.equal(historyData.ok,true);
  assert.equal(historyData.value.latest,started.command);
  assert.deepEqual(historyData.value.history,{undo:1,redo:0,undoProperty:"border-radius"});
  const recoveredPanel=fresh.live.getByRole("region",{name:"Live radius adjustment"});
  await recoveredPanel.getByText(/Saved radius/).waitFor();
  assert.equal(await app.read(),expected);
  await fresh.live.getByRole("button",{name:"Edit",exact:true}).click();
  await fresh.frame.locator("article").first().click();
  const reply=await responseFor(fresh,"undo",()=>fresh.button("Undo radius adjustment").click());
  assert.equal(reply.state,"verified",JSON.stringify(reply));
  assert.equal(reply.property,item.property);
  assert.equal(await app.read(),sizingMain);
  assert.equal((await journal(app)).length,2);
  assert.deepEqual(fresh.errors,[]);
});


test("M07b a substituted finish proof is rejected before persistence",{timeout:90000},async t=>{
  const item=sizing[0],app=await setup(t,sizingMain,{},0);
  const {field,started,panel}=await openSizing(app,item);
  await field.fill(String(item.next));
  await sizingRendered(app,item,item.next);
  let substituted=false;
  await app.page.route("**/rpc",async route=>{
    const reply=inspectionReply(route.request());
    if(reply?.value?.action==="finish"&&reply.value.command===started.command) {
      const tuple=route.request().postDataJSON();
      assert.equal(reply.value.proof.property,"width");
      reply.value.proof.property="height";
      tuple[2]=JSON.stringify(reply);
      substituted=true;
      await route.continue({postData:JSON.stringify(tuple)});
    } else await route.continue();
  });
  await panel.getByRole("button",{name:"Apply width",exact:true}).click();
  const result=await settled(app,started.command);
  assert.equal(substituted,true);
  assert.equal(result.state,"rejected",JSON.stringify(result));
  assert.equal(result.error.code,"UNVERIFIED");
  assert.equal(await app.read(),sizingMain);
  assert.deepEqual(await history(app),{undo:0,redo:0});
  assert.equal((await journal(app)).length,0);
  await sizingRendered(app,item,item.initial);
  assert.equal(await panel.getByText(/Saved width/).count(),0);
  assert.deepEqual(app.errors,[]);
});


// M07c native spacing commands: the fixture is independent authored code.
// Exact source, visible spacing, unaffected values and persistent history
// are checked separately; a computed value alone cannot authorize a write.
const spacingJSX='import React from "react";import {createRoot} from "react-dom/client";import "./app.css";createRoot(document.getElementById("root")).render(<main style={{display:"grid",gridTemplateColumns:"190px 190px",alignItems:"start"}}><article style={{width:160,height:96,padding:"8px 12px"}}>One</article><article style={{width:140,height:80,padding:4}}>Two</article></main>)';
const spacingCases=[
  {property:"padding-inline",name:"horizontal padding",initial:12,next:20,expected:[8,20,8,20]},
  {property:"padding-block",name:"vertical padding",initial:8,next:10,expected:[10,12,10,12]},
  {property:"padding-top",name:"top padding",initial:8,next:10,expected:[10,12,8,12]},
  {property:"padding-right",name:"right padding",initial:12,next:14,expected:[8,14,8,12]},
  {property:"padding-bottom",name:"bottom padding",initial:8,next:10,expected:[8,12,10,12]},
  {property:"padding-left",name:"left padding",initial:12,next:14,expected:[8,12,8,14]},
];
function currentFrame(app){const frame=app.page.frames().find(f=>f!==app.page.mainFrame()&&f.url().startsWith(app.origin));assert.ok(frame);return frame;}
async function spacingValues(app,expected) {
  await currentFrame(app).waitForFunction(expected=>{
    const els=[...document.querySelectorAll("article")];
    const keys=["paddingTop","paddingRight","paddingBottom","paddingLeft"];
    return els.length===2&&els.every((el,i)=>keys.every((key,j)=>getComputedStyle(el)[key]===expected[i][j]+"px"));
  },expected);
}
async function selectGapOwner(app) {
  await app.live.getByText("Live",{exact:true}).waitFor();
  const edit=app.live.getByRole("button",{name:"Edit",exact:true});
  if(await edit.count())await edit.click();
  await app.frame.locator("article").first().click();
  const hierarchy=app.live.getByRole("navigation",{name:"Element hierarchy"});
  await hierarchy.locator("strong").filter({hasText:/^article$/}).waitFor();
  // Select the real mounted owner through the ancestor control, and wait
  // for the keyed inspector to acknowledge it before choosing a property.
  await hierarchy.getByRole("button",{name:"main",exact:true}).click();
  await hierarchy.locator("strong").filter({hasText:/^main$/}).waitFor();
}
async function chooseSpacing(app,item,container=false,scope="This instance") {
  if(container) await selectGapOwner(app);
  else await selectCurrent(app,0);
  await app.live.getByLabel("Size property").selectOption(item.property);
  const available=await responseFor(app,"capabilities",()=>app.button("Adjust "+item.name+" live").click());
  assert.equal(available.state,"available",JSON.stringify(available));
  assert.equal(available.property,item.property);
  assert.equal(available.value,item.initial);
  const panel=app.live.getByRole("region",{name:"Live "+item.name+" adjustment"});
  const started=await responseFor(app,"begin",()=>panel.getByRole("button",{name:scope,exact:true}).click());
  assert.equal(started.state,"editing",JSON.stringify(started));
  assert.equal(started.property,item.property);
  const field=panel.getByLabel("Live "+item.name+" in pixels");
  await field.waitFor();
  return {panel,started,field};
}
for(const item of spacingCases)test("M07c "+item.name+" edits only the intended shorthand slots",{timeout:90000},async t=>{
  const app=await setup(t,spacingJSX,{},0);
  const {panel,field,started}=await chooseSpacing(app,item);
  await field.fill(String(item.next));
  await spacingValues(app,[item.expected,[4,4,4,4]]);
  assert.equal(await app.read(),spacingJSX);
  assert.equal((await journal(app)).length,0);
  await panel.getByRole("button",{name:"Apply "+item.name,exact:true}).click();
  const saved=await settled(app,started.command);
  assert.equal(saved.state,"verified",JSON.stringify(saved));
  assert.equal(saved.property,item.property);
  const replacement=item.expected.map(n=>n+"px").join(" ");
  const expected=spacingJSX.replace("8px 12px",replacement);
  assert.equal(await app.read(),expected);
  assert.equal((await journal(app)).length,1);
  const page=await app.page.context().browser().newPage();
  try{
    await page.goto(app.origin+"/");
    await page.locator("article").first().waitFor();
    const result=await page.locator("article").evaluateAll(nodes=>nodes.map(node=>["paddingTop","paddingRight","paddingBottom","paddingLeft"].map(k=>Number.parseInt(getComputedStyle(node)[k],10))));
    assert.deepEqual(result,[item.expected,[4,4,4,4]]);
  }finally{await page.close();}
  await selectCurrent(app,0);
  const undo=await responseFor(app,"undo",()=>app.button("Undo "+item.name+" adjustment").click());
  assert.equal((await settled(app,undo.command)).state,"verified");
  assert.equal(await app.read(),spacingJSX);
  await spacingValues(app,[[8,12,8,12],[4,4,4,4]]);
  await selectCurrent(app,0);
  const redo=await responseFor(app,"redo",()=>app.button("Redo "+item.name+" adjustment").click());
  assert.equal((await settled(app,redo.command)).state,"verified");
  assert.equal(await app.read(),expected);
  assert.equal((await journal(app)).length,3);
  assert.deepEqual(app.errors,[]);
});
test("M07c existing independent edge declarations form one atomic axis edit",{timeout:90000},async t=>{
  const source=spacingJSX.replace('padding:"8px 12px"','paddingTop:8,paddingBottom:8,paddingLeft:12,paddingRight:12');
  const app=await setup(t,source,{},0);
  const item=spacingCases[1],{panel,field,started}=await chooseSpacing(app,item);
  await field.fill(String(item.next));
  await spacingValues(app,[item.expected,[4,4,4,4]]);
  assert.equal(await app.read(),source);
  await field.press("Escape");
  assert.equal((await settled(app,started.command)).state,"unchanged");
  await spacingValues(app,[[8,12,8,12],[4,4,4,4]]);
  assert.equal((await journal(app)).length,0);
  const second=await chooseSpacing(app,item);
  await second.field.fill(String(item.next));
  await spacingValues(app,[item.expected,[4,4,4,4]]);
  await second.panel.getByRole("button",{name:"Apply "+item.name,exact:true}).click();
  const saved=await settled(app,second.started.command);
  assert.equal(saved.state,"verified",JSON.stringify(saved));
  assert.equal(await app.read(),source.replace("paddingTop:8,paddingBottom:8","paddingTop:10,paddingBottom:10"));
  assert.equal((await journal(app)).length,1);
  assert.equal(await panel.getByRole("alert").count(),0);
});

const flexJSX='import React from "react";import {createRoot} from "react-dom/client";import "./app.css";createRoot(document.getElementById("root")).render(<main style={{display:"flex",gap:8,width:400,height:120,alignItems:"flex-start"}}><article style={{width:80,height:60,flexShrink:0}}>One</article><article style={{width:80,height:60,flexShrink:0}}>Two</article></main>)';
async function gapValues(app,property,value,distance) {
  await currentFrame(app).waitForFunction(({property,value,distance})=>{
    const main=document.querySelector("main"),nodes=[...main.children];
    const a=nodes[0].getBoundingClientRect(),b=nodes[1].getBoundingClientRect();
    return getComputedStyle(main).getPropertyValue(property)===value+"px"&&
      a.width===80&&b.width===80&&a.height===60&&b.height===60&&Math.abs(b.x-a.right-distance)<.5;
  },{property,value,distance});
}
test("M07c flex gap belongs to the container and moves children without resizing them",{timeout:120000},async t=>{
  const app=await setup(t,flexJSX,{},0),item={property:"gap",name:"gap",initial:8,next:16};
  const {panel,field,started}=await chooseSpacing(app,item,true);
  await field.fill("16");await gapValues(app,"gap",16,16);
  assert.equal(await app.read(),flexJSX);
  await panel.getByRole("button",{name:"Apply gap",exact:true}).click();
  const saved=await settled(app,started.command);
  assert.equal(saved.state,"verified",JSON.stringify(saved));
  assert.deepEqual(saved.check.gapOwner,{kind:"flex",children:2});
  assert.equal(await app.read(),flexJSX.replace("gap:8","gap:16"));
  const page=await app.page.context().browser().newPage();
  try{
    await page.goto(app.origin+"/");
    await page.locator("article").first().waitFor();
    assert.equal(await page.locator("main").evaluate(node=>getComputedStyle(node).gap),"16px");
  }finally{await page.close();}
  await selectGapOwner(app);
  const undo=await responseFor(app,"undo",()=>app.button("Undo gap adjustment").click());
  assert.equal((await settled(app,undo.command)).state,"verified");
  assert.equal(await app.read(),flexJSX);await gapValues(app,"gap",8,8);
  await selectGapOwner(app);
  const redo=await responseFor(app,"redo",()=>app.button("Redo gap adjustment").click());
  assert.equal((await settled(app,redo.command)).state,"verified");
  assert.equal(await app.read(),flexJSX.replace("gap:8","gap:16"));await gapValues(app,"gap",16,16);
  assert.equal((await journal(app)).length,3);assert.deepEqual(app.errors,[]);
});
const gridJSX='import React from "react";import {createRoot} from "react-dom/client";import s from "./grid.module.css";import "./app.css";createRoot(document.getElementById("root")).render(<main className={s.grid}><article style={{width:80,height:60}}>One</article><article style={{width:80,height:60}}>Two</article><article style={{width:80,height:60}}>Three</article><article style={{width:80,height:60}}>Four</article></main>)';
const gridCSS='.grid {display:grid;grid-template-columns:100px 100px;grid-template-rows:70px 70px;gap:8px 12px;height:190px;align-items:start;}';
for(const item of [{property:"row-gap",name:"row gap",initial:8,next:14,expected:"14px 12px"},{property:"column-gap",name:"column gap",initial:12,next:18,expected:"8px 18px"}])test("M07c CSS Module "+item.name+" edits only its axis",{timeout:120000},async t=>{
  const app=await setup(t,gridJSX,{"grid.module.css":gridCSS},0);
  await selectGapOwner(app);
  await app.live.getByLabel("Size property").selectOption(item.property);
  const cap=await responseFor(app,"capabilities",()=>app.button("Adjust "+item.name+" live").click());
  assert.equal(cap.state,"available",JSON.stringify(cap));
  assert.deepEqual(cap.scopes,["global"]);
  const panel=app.live.getByRole("region",{name:"Live "+item.name+" adjustment"});
  const started=await responseFor(app,"begin",()=>panel.getByRole("button",{name:"Across the product",exact:true}).click());
  assert.equal(started.state,"editing",JSON.stringify(started));
  await panel.getByLabel("Live "+item.name+" in pixels").fill(String(item.next));
  await currentFrame(app).waitForFunction(({property,next})=>getComputedStyle(document.querySelector("main")).getPropertyValue(property)===next+"px",item);
  assert.equal(await app.read("grid.module.css"),gridCSS);
  await panel.getByRole("button",{name:"Apply "+item.name,exact:true}).click();
  const saved=await settled(app,started.command);
  assert.equal(saved.state,"verified",JSON.stringify(saved));
  assert.deepEqual(saved.check.gapOwner,{kind:"grid",children:4});
  assert.equal(await app.read("grid.module.css"),gridCSS.replace("8px 12px",item.expected));
  assert.equal(await app.read(),gridJSX);
  assert.equal((await journal(app)).length,1);assert.deepEqual(app.errors,[]);
});
test("M07c ambiguous shorthand/longhand ownership and non-container gap refuse without writes",{timeout:90000},async t=>{
  const source=spacingJSX.replace('padding:"8px 12px"','padding:8,paddingTop:4,gap:8');
  const app=await setup(t,source,{},0);
  for(const item of [{property:"padding-top",name:"top padding"},{property:"gap",name:"gap"}]){
    await selectCurrent(app,0);
    await app.live.getByLabel("Size property").selectOption(item.property);
    const pending=app.page.waitForResponse(r=>commandRequest(r.request())?.payload.action==="capabilities");
    await app.button("Adjust "+item.name+" live").click();
    const response=await (await pending).json();
    assert.equal(response.ok,false,JSON.stringify(response));
    assert.ok(["UNSUPPORTED","AMBIGUOUS_SOURCE","UNVERIFIED"].includes(response.error.code),JSON.stringify(response));
    assert.equal(await app.read(),source);
    assert.deepEqual(await history(app),{undo:0,redo:0});
    assert.equal((await journal(app)).length,0);
  }
});
test("M07c gap enlargement that shrinks children refuses and restores the complete preview",{timeout:90000},async t=>{
  const source=flexJSX.replace("width:400","width:150").replaceAll("flexShrink:0","flexShrink:1");
  const app=await setup(t,source,{},0),item={property:"gap",name:"gap",initial:8,next:24};
  const {field,started}=await chooseSpacing(app,item,true);
  await field.fill("24");
  const result=await settled(app,started.command);
  assert.equal(result.state,"rejected",JSON.stringify(result));
  assert.equal(result.error.code,"UNSAFE_LAYOUT",JSON.stringify(result));
  assert.equal(await app.read(),source);
  await currentFrame(app).waitForFunction(()=>getComputedStyle(document.querySelector("main")).gap==="8px");
  assert.deepEqual(await history(app),{undo:0,redo:0});
  assert.equal((await journal(app)).length,0);
  assert.deepEqual(app.errors,[]);
});

 
// M07d: the same command journal, actual Chromium preview and source
// verification for a finite typed appearance vocabulary. No mocked computed
// style or regenerated undo is accepted as a passing fixture.
const appearanceJSX='import React from "react";import {createRoot} from "react-dom/client";import "./app.css";createRoot(document.getElementById("root")).render(<main style={{display:"grid",gridTemplateColumns:"240px 160px",gridTemplateRows:"140px",width:400}}><article style={{boxSizing:"border-box",width:150,height:80,justifySelf:"start",alignSelf:"start",textAlign:"left",fontFamily:"sans-serif",fontSize:16,fontWeight:400,fontStyle:"normal",lineHeight:"24px",letterSpacing:"0px",color:"#112233",backgroundColor:"#8899aa",borderColor:"#334455",borderWidth:2,borderStyle:"solid",opacity:0.8}}>One</article><article style={{width:120,height:60,color:"#445566",fontSize:14}}>Two</article></main>)';
const appearanceCSS="body{margin:8px}";
const appearanceCases=[
  ["text-align","text alignment","left","center",'textAlign:"left"','textAlign:"center"'],
  ["justify-self","horizontal alignment","start","center",'justifySelf:"start"','justifySelf:"center"'],
  ["align-self","vertical alignment","start","center",'alignSelf:"start"','alignSelf:"center"'],
  ["font-family","font family","sans-serif","serif",'fontFamily:"sans-serif"','fontFamily:"serif"'],
  ["font-size","font size","16px","20px","fontSize:16","fontSize:20"],
  ["font-weight","font weight","400","600","fontWeight:400","fontWeight:600"],
  ["font-style","font style","normal","italic",'fontStyle:"normal"','fontStyle:"italic"'],
  ["line-height","line height","24px","30px",'lineHeight:"24px"','lineHeight:"30px"'],
  ["letter-spacing","letter spacing","0px","2px",'letterSpacing:"0px"','letterSpacing:"2px"'],
  ["color","text color","#112233","#225577",'color:"#112233"','color:"#225577"'],
  ["background-color","background color","#8899aa","#ccddee",'backgroundColor:"#8899aa"','backgroundColor:"#ccddee"'],
  ["border-color","border color","#334455","#667788",'borderColor:"#334455"','borderColor:"#667788"'],
  ["border-width","border width","2px","4px","borderWidth:2","borderWidth:4"],
  ["border-style","border style","solid","dashed",'borderStyle:"solid"','borderStyle:"dashed"'],
  ["opacity","opacity","0.8","0.6","opacity:0.8","opacity:0.6"],
].map(([property,name,initial,next,before,after])=>({property,name,initial,next,before,after}));
function computedAppearance(value){
  return value.startsWith("#")?"rgb("+[1,3,5].map(i=>parseInt(value.slice(i,i+2),16)).join(", ")+")":value;
}
async function openAppearance(app,item,{container=false,scope="This instance"}={}){
  if(container)await selectGapOwner(app);else {
    await selectCurrent(app,0);
    await app.live.getByRole("navigation",{name:"Element hierarchy"}).locator("strong").filter({hasText:/^article$/}).waitFor();
  }
  await app.live.getByLabel("Size property").selectOption(item.property);
  const available=await responseFor(app,"capabilities",()=>app.button("Adjust "+item.name+" live").click());
  assert.equal(available.state,"available",JSON.stringify(available));assert.equal(available.property,item.property);
  assert.equal(available.value,item.initial);
  const panel=app.live.getByRole("region",{name:"Live "+item.name+" adjustment"});
  const started=await responseFor(app,"begin",()=>panel.getByRole("button",{name:scope,exact:true}).click());
  assert.equal(started.state,"editing",JSON.stringify(started));assert.equal(started.property,item.property);
  const field=panel.getByLabel("Live "+item.name+" value");await field.waitFor();
  return {panel,started,field};
}
async function appearanceRendered(app,item,value,selector="article"){
  await currentFrame(app).waitForFunction(({property,raw,selector})=>{
    const node=document.querySelector(selector),sibling=document.querySelectorAll("article")[1];
    const rendered=node&&getComputedStyle(node).getPropertyValue(property);
    return !!node&&(rendered===raw||(property==="letter-spacing"&&raw==="0px"&&rendered==="normal"))&&
      !!sibling&&getComputedStyle(sibling).color==="rgb(68, 85, 102)"&&getComputedStyle(sibling).fontSize==="14px";
  },{property:item.property,raw:computedAppearance(value),selector});
}
async function appearancePosition(app,item,selector="article"){
  return currentFrame(app).evaluate(({property,selector})=>{
    const el=document.querySelector(selector),r=el.getBoundingClientRect();
    if(property==="text-align"){const range=document.createRange();range.selectNodeContents(el);const box=range.getBoundingClientRect();return [box.x,box.y];}
    if(["align-items","justify-content"].includes(property)){const box=el.firstElementChild.getBoundingClientRect();return [box.x,box.y];}
    return [r.x,r.y];
  },{property:item.property,selector});
}
for(const item of appearanceCases)test("M07d "+item.name+" uses a typed preview, durable source and exact inverse",{timeout:120000},async t=>{
  const app=await setup(t,appearanceJSX,{"app.css":appearanceCSS},0);
  const a=await openAppearance(app,item);
  const positionBefore=await appearancePosition(app,item);
  const trackingWidth=()=>currentFrame(app).evaluate(()=>{const range=document.createRange();range.selectNodeContents(document.querySelector("article"));return range.getBoundingClientRect().width;});
  const beforeTracking=item.property==="letter-spacing"?await trackingWidth():null;
  await a.field.fill(item.next);await appearanceRendered(app,item,item.next);
  if(["text-align","justify-self","align-self"].includes(item.property))
    assert.notDeepEqual(await appearancePosition(app,item),positionBefore);
  if(item.property==="letter-spacing")assert.ok(await trackingWidth()>beforeTracking,"positive tracking must widen the measured text");
  assert.equal(await app.read(),appearanceJSX);assert.equal((await journal(app)).length,0);
  await a.field.press("Escape");assert.equal((await settled(app,a.started.command)).state,"unchanged");
  await appearanceRendered(app,item,item.initial);assert.equal(await app.read(),appearanceJSX);
  if(item.property==="letter-spacing")assert.equal(await trackingWidth(),beforeTracking);
  const b=await openAppearance(app,item);
  await b.field.fill(item.next);await appearanceRendered(app,item,item.next);
  await b.panel.getByRole("button",{name:"Apply "+item.name,exact:true}).click();
  const saved=await settled(app,b.started.command);
  assert.equal(saved.state,"verified",JSON.stringify(saved));assert.equal(saved.property,item.property);assert.equal(saved.check.value,item.next);
  const expected=appearanceJSX.replace(item.before,item.after);
  assert.notEqual(expected,appearanceJSX);assert.equal(await app.read(),expected);assert.equal((await journal(app)).length,1);
  const page=await app.page.context().browser().newPage();
  try{
    await page.goto(app.origin+"/");await page.locator("article").first().waitFor();
    assert.equal(await page.locator("article").first().evaluate((e,p)=>getComputedStyle(e).getPropertyValue(p),item.property),computedAppearance(item.next));
    assert.equal(await page.locator("article").nth(1).evaluate(e=>getComputedStyle(e).color),"rgb(68, 85, 102)");
  }finally{await page.close();}
  await selectCurrent(app,0);
  const undo=await responseFor(app,"undo",()=>app.button("Undo "+item.name+" adjustment").click());
  assert.equal((await settled(app,undo.command)).state,"verified");assert.equal(await app.read(),appearanceJSX);
  await appearanceRendered(app,item,item.initial);
  await selectCurrent(app,0);
  const redo=await responseFor(app,"redo",()=>app.button("Redo "+item.name+" adjustment").click());
  assert.equal((await settled(app,redo.command)).state,"verified");assert.equal(await app.read(),expected);
  assert.equal((await journal(app)).length,3);assert.deepEqual(app.errors,[]);
});
const alignJSX='import React from "react";import {createRoot} from "react-dom/client";import "./app.css";createRoot(document.getElementById("root")).render(<main style={{display:"flex",width:400,height:120,alignItems:"start",justifyContent:"start"}}><article style={{width:80,height:60,flexShrink:0}}>One</article><article style={{width:80,height:60,flexShrink:0,color:"#445566",fontSize:14}}>Two</article></main>)';
for(const item of [{property:"align-items",name:"align items",initial:"start",next:"center",before:'alignItems:"start"',after:'alignItems:"center"'},{property:"justify-content",name:"justify content",initial:"start",next:"center",before:'justifyContent:"start"',after:'justifyContent:"center"'}])test("M07d flex "+item.name+" moves existing children without resizing",{timeout:120000},async t=>{
  const app=await setup(t,alignJSX,{"app.css":appearanceCSS},0),a=await openAppearance(app,item,{container:true});
  const initial=await appearancePosition(app,item,"main");
  await a.field.fill(item.next);await appearanceRendered(app,item,item.next,"main");
  assert.notDeepEqual(await appearancePosition(app,item,"main"),initial);
  assert.deepEqual(await currentFrame(app).evaluate(()=>[...document.querySelectorAll("article")].map(e=>[e.offsetWidth,e.offsetHeight])),[[80,60],[80,60]]);
  assert.equal(await app.read(),alignJSX);
  await a.panel.getByRole("button",{name:"Apply "+item.name,exact:true}).click();
  const saved=await settled(app,a.started.command);assert.equal(saved.state,"verified",JSON.stringify(saved));
  assert.equal(await app.read(),alignJSX.replace(item.before,item.after));assert.equal((await journal(app)).length,1);
  await selectGapOwner(app);
  const undo=await responseFor(app,"undo",()=>app.button("Undo "+item.name+" adjustment").click());
  assert.equal((await settled(app,undo.command)).state,"verified");assert.equal(await app.read(),alignJSX);
  await selectGapOwner(app);
  const redo=await responseFor(app,"redo",()=>app.button("Redo "+item.name+" adjustment").click());
  assert.equal((await settled(app,redo.command)).state,"verified");assert.equal(await app.read(),alignJSX.replace(item.before,item.after));
  assert.deepEqual(app.errors,[]);
});
const moduleAppearanceJSX='import React from "react";import {createRoot} from "react-dom/client";import s from "./card.module.css";import "./app.css";createRoot(document.getElementById("root")).render(<main><article className={s.card}>One</article><article style={{fontSize:14,color:"#445566"}}>Two</article></main>)';
const moduleAppearanceCSS='.card {width:150px;height:80px;font-size:16px;color:#112233;border:2px solid #334455;background-color:#8899aa;}';
test("M07d direct CSS Module color edits require explicit shared scope and preserve other declarations",{timeout:120000},async t=>{
  const app=await setup(t,moduleAppearanceJSX,{"app.css":appearanceCSS,"card.module.css":moduleAppearanceCSS},0);
  const item=appearanceCases.find(x=>x.property==="color"),a=await openAppearance(app,item,{scope:"Across the product"});
  await a.field.fill(item.next);await appearanceRendered(app,item,item.next);assert.equal(await app.read("card.module.css"),moduleAppearanceCSS);
  await a.panel.getByRole("button",{name:"Apply "+item.name,exact:true}).click();
  const saved=await settled(app,a.started.command);assert.equal(saved.state,"verified",JSON.stringify(saved));
  assert.equal(await app.read("card.module.css"),moduleAppearanceCSS.replace(item.initial,item.next));
  assert.equal(await app.read(),moduleAppearanceJSX);await selectCurrent(app,0);
  const undo=await responseFor(app,"undo",()=>app.button("Undo text color adjustment").click());
  assert.equal((await settled(app,undo.command)).state,"verified");assert.equal(await app.read("card.module.css"),moduleAppearanceCSS);
  await selectCurrent(app,0);
  const redo=await responseFor(app,"redo",()=>app.button("Redo text color adjustment").click());
  assert.equal((await settled(app,redo.command)).state,"verified");assert.equal(await app.read("card.module.css"),moduleAppearanceCSS.replace(item.initial,item.next));
  assert.deepEqual(app.errors,[]);
});
test("M07d inherited/dynamic and overlapping appearance declarations are refusals",{timeout:120000},async t=>{
  const source=appearanceJSX.replace('import "./app.css";','import "./app.css";const tone="#112233";').replace('color:"#112233"','color:tone').replace('borderColor:"#334455"','borderColor:"#334455",borderTopColor:"#334455"').replace('fontFamily:"sans-serif",','').replace('letterSpacing:"0px"','letterSpacing:"normal"').replace('display:"grid"','display:"flex"');
  const app=await setup(t,source,{"app.css":appearanceCSS},0);
  for(const item of appearanceCases.filter(x=>["color","font-family","border-color","justify-self","letter-spacing"].includes(x.property))){
    await selectCurrent(app,0);await app.live.getByLabel("Size property").selectOption(item.property);
    const pending=app.page.waitForResponse(r=>commandRequest(r.request())?.payload.action==="capabilities");
    await app.button("Adjust "+item.name+" live").click();const response=await (await pending).json();
    assert.equal(response.ok,false,JSON.stringify(response));
    assert.ok(["UNSUPPORTED","AMBIGUOUS_SOURCE","UNVERIFIED"].includes(response.error.code),JSON.stringify(response));
    assert.equal(await app.read(),source);assert.deepEqual(await history(app),{undo:0,redo:0});assert.equal((await journal(app)).length,0);
  }
});
test("M07d injected CSS and cross-property values cannot reach the preview or writer",{timeout:90000},async t=>{
  const item=appearanceCases.find(x=>x.property==="color"),app=await setup(t,appearanceJSX,{"app.css":appearanceCSS},0),a=await openAppearance(app,item);
  const malformed=await app.rpc({action:"update",command:a.started.command,sequence:1,value:"#112233;display:none"});
  assert.equal(malformed.ok,false);assert.equal(malformed.error.code,"INVALID_INPUT");
  await appearanceRendered(app,item,item.initial);
  const wrong=await app.rpc({action:"update",command:a.started.command,sequence:1,value:"center"});
  assert.equal(wrong.ok,false);assert.equal(wrong.error.code,"INVALID_INPUT");
  const cancelled=await app.rpc({action:"cancel",command:a.started.command});assert.equal(cancelled.ok,true);assert.equal(cancelled.value.state,"unchanged");
  await appearanceRendered(app,item,item.initial);assert.equal(await app.read(),appearanceJSX);assert.equal((await journal(app)).length,0);
});
test("M07d equal typed values do not authorize a substituted finish property",{timeout:90000},async t=>{
  const item=appearanceCases.find(x=>x.property==="color"),app=await setup(t,appearanceJSX,{"app.css":appearanceCSS},0),a=await openAppearance(app,item);
  await a.field.fill(item.next);await appearanceRendered(app,item,item.next);
  let substituted=false;
  await app.page.route("**/rpc",async route=>{
    const reply=inspectionReply(route.request());
    if(reply?.value?.action==="finish"&&reply.value.command===a.started.command){
      const tuple=route.request().postDataJSON();reply.value.proof.property="background-color";tuple[2]=JSON.stringify(reply);substituted=true;
      await route.continue({postData:JSON.stringify(tuple)});
    }else await route.continue();
  });
  await a.panel.getByRole("button",{name:"Apply text color",exact:true}).click();
  const result=await settled(app,a.started.command);
  assert.equal(substituted,true);assert.equal(result.state,"rejected");assert.equal(result.error.code,"UNVERIFIED");
  await appearanceRendered(app,item,item.initial);assert.equal(await app.read(),appearanceJSX);assert.equal((await journal(app)).length,0);
});

test("M07d stale source changes are preserved and typed draft writes nothing",{timeout:90000},async t=>{
  const item=appearanceCases.find(x=>x.property==="font-size"),app=await setup(t,appearanceJSX,{"app.css":appearanceCSS},0),a=await openAppearance(app,item);
  await a.field.fill(item.next);await appearanceRendered(app,item,item.next);
  const outside=appearanceJSX.replace("Two</article>","Changed by agent</article>");
  await app.f.write("main.jsx",outside);
  await a.panel.getByRole("alert").waitFor();
  const outcome=await settled(app,a.started.command);
  assert.ok(["rejected","unchanged"].includes(outcome.state),JSON.stringify(outcome));
  assert.equal(await a.panel.getByText(/Saved font size/).count(),0);
  assert.equal(await app.read(),outside);assert.equal((await journal(app)).length,0);
});
test("M07d mixed string and numeric history replays the actual recorded property",{timeout:120000},async t=>{
  const app=await setup(t,appearanceJSX,{"app.css":appearanceCSS},0),item=appearanceCases.find(x=>x.property==="color");
  const a=await openAppearance(app,item);
  await a.field.fill(item.next);await appearanceRendered(app,item,item.next);
  await a.panel.getByRole("button",{name:"Apply text color",exact:true}).click();
  assert.equal((await settled(app,a.started.command)).state,"verified");
  const intermediate=appearanceJSX.replace(item.before,item.after);
  assert.equal(await app.read(),intermediate);
  await selectCurrent(app,0);await app.live.getByLabel("Size property").selectOption("width");
  const cap=await responseFor(app,"capabilities",()=>app.button("Adjust width live").click());
  assert.equal(cap.state,"available",JSON.stringify(cap));
  const panel=app.live.getByRole("region",{name:"Live width adjustment"});
  const b=await responseFor(app,"begin",()=>panel.getByRole("button",{name:"This instance",exact:true}).click());
  assert.equal(b.state,"editing",JSON.stringify(b));await panel.getByLabel("Live width in pixels").fill("160");
  await currentFrame(app).waitForFunction(()=>getComputedStyle(document.querySelector("article")).width==="160px");
  await panel.getByRole("button",{name:"Apply width",exact:true}).click();
  assert.equal((await settled(app,b.command)).state,"verified");
  const final=intermediate.replace("width:150","width:160");
  assert.equal(await app.read(),final);
  for(const [action,name,expected,property] of [["undo","width",intermediate,"width"],["undo","text color",appearanceJSX,"color"],["redo","text color",intermediate,"color"],["redo","width",final,"width"]]){
    await selectCurrent(app,0);
    const response=await responseFor(app,action,()=>app.button((action==="undo"?"Undo ":"Redo ")+name+" adjustment").click());
    const result=await settled(app,response.command);assert.equal(result.state,"verified",JSON.stringify(result));assert.equal(result.property,property);
    assert.equal(await app.read(),expected);
  }
  assert.equal((await journal(app)).length,6);assert.deepEqual(app.errors,[]);
});

 
// M07e copy is a bounded literal command, not an HTML editor. Exercise the
// actual running text node, exact authored bytes and the single journal.
const copyMain='import React from "react";import {createRoot} from "react-dom/client";import "./app.css";\r\nconst before="🌱";\r\ncreateRoot(document.getElementById("root")).render(<main><article id="copy">Pay &amp; review 🚀</article><article id="peer">Keep <strong>inner</strong> copy</article></main>);\r\n';
const copyCSS="body{margin:8px}main{width:640px;max-width:100%}article{box-sizing:border-box;width:100%;min-height:40px;padding:8px;font-size:16px}";
const initialCopy="Pay & review 🚀";
const attackCopy='<img src=x onerror="window.__quilTextAttack=1"> {window.__quilTextAttack=2} &amp; "ok" \'yes\' 👋';
const encodedCopy="&lt;img src=x onerror=&quot;window.__quilTextAttack=1&quot;&gt; &#123;window.__quilTextAttack=2&#125; &amp;amp; &quot;ok&quot; &#39;yes&#39; 👋";
async function textRendered(app,value,selector="#copy"){
  await currentFrame(app).waitForFunction(({selector,value})=>{
    const e=document.querySelector(selector);
    return e?.childNodes.length===1&&e.firstChild.nodeType===3&&e.firstChild.data===value&&
      !document.querySelector("img")&&window.__quilTextAttack===undefined;
  },{selector,value});
}
async function textPanel(app,initial=initialCopy,selector="#copy",scope="This instance"){
  await app.live.getByText("Live",{exact:true}).waitFor();
  const edit=app.live.getByRole("button",{name:"Edit",exact:true});if(await edit.count())await edit.click();
  await app.frame.locator(selector).click();
  const tag=await app.frame.locator(selector).evaluate(node=>node.localName);
  await app.live.getByRole("navigation",{name:"Element hierarchy"}).locator("strong").filter({hasText:new RegExp("^"+tag+"$")}).waitFor();
  await app.live.getByLabel("Size property").selectOption("text");
  const available=await responseFor(app,"capabilities",()=>app.button("Adjust text live").click());
  assert.equal(available.state,"available",JSON.stringify(available));assert.equal(available.value,initial);assert.equal(available.property,"text");
  const panel=app.live.getByRole("region",{name:"Live text adjustment"});
  const started=await responseFor(app,"begin",()=>panel.getByRole("button",{name:scope,exact:true}).click());
  assert.equal(started.state,"editing",JSON.stringify(started));assert.equal(started.property,"text");
  const field=panel.getByLabel("Live text value");await field.waitFor();assert.equal(await field.inputValue(),initial);
  return {panel,started,field,available};
}
test("M07e literal copy safely escapes markup, braces, entities and Unicode with exact cancel, reload and inverse",{timeout:120000},async t=>{
  const app=await setup(t,copyMain,{"app.css":copyCSS},0),a=await textPanel(app);
  await currentFrame(app).evaluate(()=>{window.originalQuilCopy=document.querySelector("#copy").firstChild;});
  await a.field.fill(attackCopy);await textRendered(app,attackCopy);
  assert.equal(await currentFrame(app).evaluate(()=>document.querySelector("#copy").firstChild===window.originalQuilCopy),true);
  assert.equal(await currentFrame(app).evaluate(()=>document.querySelector("#peer").textContent),"Keep inner copy");
  assert.equal(await app.read(),copyMain);assert.equal((await journal(app)).length,0);
  await a.field.press("Escape");assert.equal((await settled(app,a.started.command)).state,"unchanged");await textRendered(app,initialCopy);
  assert.equal(await currentFrame(app).evaluate(()=>document.querySelector("#copy").firstChild===window.originalQuilCopy),true);
  const b=await textPanel(app);
  await b.field.fill(attackCopy);await textRendered(app,attackCopy);
  await b.panel.getByRole("button",{name:"Apply text",exact:true}).click();
  const saved=await settled(app,b.started.command);
  assert.equal(saved.state,"verified",JSON.stringify(saved));assert.equal(saved.property,"text");assert.equal(saved.check.value,attackCopy);
  const expected=copyMain.replace("Pay &amp; review 🚀",encodedCopy);
  assert.equal(await app.read(),expected);assert.equal((await journal(app)).length,1);
  const page=await app.page.context().browser().newPage();
  try{
    await page.goto(app.origin+"/");await page.locator("#copy").waitFor();
    assert.equal(await page.locator("#copy").textContent(),attackCopy);
    assert.equal(await page.locator("img").count(),0);assert.equal(await page.evaluate(()=>window.__quilTextAttack),undefined);
    assert.equal(await page.locator("#peer strong").textContent(),"inner");
  }finally{await page.close();}
  await selectCurrent(app,0);
  await app.live.getByLabel("Inspect property").selectOption("text");
  await app.button("Explain source").click();
  const explain=app.live.getByRole("region",{name:"Source"});
  await explain.getByText(/^main\.jsx · line 3 \[/).waitFor();
  assert.equal(await explain.locator("strong").textContent(),encodedCopy,"escaped authored source remains explainable");
  const undo=await responseFor(app,"undo",()=>app.button("Undo text adjustment").click());
  assert.equal((await settled(app,undo.command)).state,"verified");assert.equal(await app.read(),copyMain);await textRendered(app,initialCopy);
  await selectCurrent(app,0);
  const redo=await responseFor(app,"redo",()=>app.button("Redo text adjustment").click());
  assert.equal((await settled(app,redo.command)).state,"verified");assert.equal(await app.read(),expected);await textRendered(app,attackCopy);
  assert.equal((await journal(app)).length,3);assert.deepEqual(app.errors,[]);
});
test("M07e untouched copy is a true no-op; nested text is only editable at its literal leaf",{timeout:120000},async t=>{
  const app=await setup(t,copyMain,{"app.css":copyCSS},0),a=await textPanel(app);
  await a.panel.getByRole("button",{name:"Apply text",exact:true}).click();
  const noop=await settled(app,a.started.command);assert.equal(noop.state,"unchanged");assert.equal(noop.reason,"no-op");
  assert.equal(await app.read(),copyMain);assert.equal((await journal(app)).length,0);
  await app.frame.locator("#peer strong").click();
  const hierarchy=app.live.getByRole("navigation",{name:"Element hierarchy"});
  await hierarchy.locator("strong").filter({hasText:/^strong$/}).waitFor();
  await hierarchy.getByRole("button",{name:"article",exact:true}).click();
  await hierarchy.locator("strong").filter({hasText:/^article$/}).waitFor();
  await app.live.getByLabel("Size property").selectOption("text");
  let pending=app.page.waitForResponse(r=>commandRequest(r.request())?.payload.action==="capabilities");
  await app.button("Adjust text live").click();
  let result=await (await pending).json();assert.equal(result.ok,false);
  assert.equal(await app.read(),copyMain);
  const b=await textPanel(app,"inner","#peer strong");
  await b.field.fill("inner & chosen");await textRendered(app,"inner & chosen","#peer strong");
  await b.panel.getByRole("button",{name:"Apply text",exact:true}).click();
  const saved=await settled(app,b.started.command);assert.equal(saved.state,"verified",JSON.stringify(saved));
  assert.equal(await app.read(),copyMain.replace("<strong>inner</strong>","<strong>inner &amp; chosen</strong>"));
  assert.equal(await currentFrame(app).evaluate(()=>document.querySelector("#peer").textContent),"Keep inner & chosen copy");
  assert.equal((await journal(app)).length,1);assert.deepEqual(app.errors,[]);
});
const guardedCopy='import React from "react";import {createRoot} from "react-dom/client";import "./app.css";const message="Dynamic";function Repeat(){return <article>Repeat literal</article>}createRoot(document.getElementById("root")).render(<main><article>{message}</article><article data-i18n="translated">Translation</article><article className="generated">Generated</article><article aria-live="polite">Announcement</article><Repeat/><Repeat/>{location.pathname==="/"&&<article>Conditional copy</article>}<article>Eligible</article></main>)';
test("M07e expressions, translations, generated/live text, repeated sites and conditional copy are refused",{timeout:120000},async t=>{
  const app=await setup(t,guardedCopy,{"app.css":copyCSS+'.generated::before{content:"Prefix"}'},0);
  for(const [i,copy] of [[0,"Dynamic"],[1,"Translation"],[2,"Generated"],[3,"Announcement"],[4,"Repeat literal"],[6,"Conditional copy"]]){
    await selectCurrent(app,i);
    await app.live.getByText(copy,{exact:true}).waitFor();
    await app.live.getByRole("navigation",{name:"Element hierarchy"}).locator("strong").filter({hasText:/^article$/}).waitFor();
    await app.live.getByLabel("Size property").selectOption("text");
    const pending=app.page.waitForResponse(r=>commandRequest(r.request())?.payload.action==="capabilities");
    await app.button("Adjust text live").click();
    const response=await (await pending).json();
    assert.equal(response.ok,false,JSON.stringify(response));assert.ok(["UNSUPPORTED","AMBIGUOUS_SOURCE","UNVERIFIED","STALE_TARGET"].includes(response.error.code),JSON.stringify(response));
    assert.equal(await app.read(),guardedCopy);assert.deepEqual(await history(app),{undo:0,redo:0});assert.equal((await journal(app)).length,0);
  }
  const b=await textPanel(app,"Eligible","article:nth-last-child(1)");
  await b.field.fill("Eligible edit");await b.panel.getByRole("button",{name:"Apply text",exact:true}).click();
  assert.equal((await settled(app,b.started.command)).state,"verified");
  assert.equal(await app.read(),guardedCopy.replace(">Eligible</article>",">Eligible edit</article>"));
});
test("M07e malformed and oversized text payloads cannot reach the node or the writer",{timeout:90000},async t=>{
  const app=await setup(t,copyMain,{"app.css":copyCSS},0),a=await textPanel(app);
  for(const value of [""," ","\n", "foo\tbar", "\u0000", "\ud800", "\u202eabc","x".repeat(513),33]){
    const invalid=await app.rpc({action:"update",command:a.started.command,sequence:1,value});
    assert.equal(invalid.ok,false,JSON.stringify(invalid));assert.equal(invalid.error.code,"INVALID_INPUT");
    await textRendered(app,initialCopy);assert.equal(await app.read(),copyMain);
  }
  const cancelled=await app.rpc({action:"cancel",command:a.started.command});assert.equal(cancelled.ok,true);assert.equal(cancelled.value.state,"unchanged");
  assert.equal((await journal(app)).length,0);
});
test("M07e overlong copy cannot create hidden overflow or a durable write",{timeout:90000},async t=>{
  const app=await setup(t,copyMain,{"app.css":copyCSS+"#copy{width:190px;height:40px;overflow:hidden;white-space:nowrap}"},0),a=await textPanel(app);
  await a.field.fill("W".repeat(200));
  const result=await settled(app,a.started.command);
  assert.equal(result.state,"rejected",JSON.stringify(result));assert.equal(result.error.code,"UNSAFE_LAYOUT");
  await textRendered(app,initialCopy);assert.equal(await app.read(),copyMain);assert.equal((await journal(app)).length,0);
});
test("M07e concurrent runtime copy wins; unconfirmed restoration blocks edits without overwriting app data",{timeout:90000},async t=>{
  const app=await setup(t,copyMain,{"app.css":copyCSS},0),a=await textPanel(app);
  await a.field.fill("Preview only");await textRendered(app,"Preview only");
  await currentFrame(app).evaluate(()=>{document.querySelector("#copy").firstChild.data="Application change";});
  await textRendered(app,"Application change");
  const result=await app.rpc({action:"cancel",command:a.started.command});
  assert.equal(result.ok,true,JSON.stringify(result));
  assert.equal(result.value.state,"rejected",JSON.stringify(result.value));assert.equal(result.value.error.code,"RESET_FAILED");
  await textRendered(app,"Application change");
  assert.equal(await app.read(),copyMain);assert.deepEqual(await history(app),{undo:0,redo:0});assert.equal((await journal(app)).length,0);
  const cap=await app.rpc({action:"capabilities",instance:a.started.instance,property:"text",context:{kind:"base"}});
  assert.equal(cap.ok,false);
});
test("M07e concurrent source changes survive text preview invalidation",{timeout:90000},async t=>{
  const app=await setup(t,copyMain,{"app.css":copyCSS},0),a=await textPanel(app);
  await a.field.fill("Preview only");await textRendered(app,"Preview only");
  const outside=copyMain.replace("Pay &amp; review 🚀","Author changed");
  await app.f.write("main.jsx",outside);
  await a.panel.getByRole("alert").waitFor();
  const outcome=await settled(app,a.started.command);
  assert.ok(["rejected","unchanged"].includes(outcome.state),JSON.stringify(outcome));
  assert.equal(await app.read(),outside);assert.equal((await journal(app)).length,0);assert.equal(await a.panel.getByText(/Saved text/).count(),0);
});
test("M07e a forged finish proof with the same typed string cannot substitute a color property",{timeout:90000},async t=>{
  const source=copyMain.replace("Pay &amp; review 🚀","#112233");
  const app=await setup(t,source,{"app.css":copyCSS},0),a=await textPanel(app,"#112233");
  await a.field.fill("#445566");await textRendered(app,"#445566");
  let forged=false;
  await app.page.route("**/rpc",async route=>{
    const reply=inspectionReply(route.request());
    if(reply?.value?.action==="finish"&&reply.value.command===a.started.command){
      const tuple=route.request().postDataJSON();assert.equal(reply.value.proof.property,"text");
      reply.value.proof.property="color";tuple[2]=JSON.stringify(reply);forged=true;
      await route.continue({postData:JSON.stringify(tuple)});
    }else await route.continue();
  });
  await a.panel.getByRole("button",{name:"Apply text",exact:true}).click();
  const result=await settled(app,a.started.command);
  assert.equal(forged,true);assert.equal(result.state,"rejected");assert.equal(result.error.code,"UNVERIFIED");
  await textRendered(app,"#112233");assert.equal(await app.read(),source);assert.equal((await journal(app)).length,0);
});
test("M07e lost copy save reply and host restart preserve one exact receipt and text history",{timeout:150000},async t=>{
  const app=await setup(t,copyMain,{"app.css":copyCSS},0),a=await textPanel(app);
  await a.field.fill("Saved & checked");await textRendered(app,"Saved & checked");
  let receipt,dropped=false;const gate=Promise.withResolvers();t.after(()=>gate.resolve());
  await app.page.route("**/rpc",async route=>{
    const req=commandRequest(route.request());
    if(req?.payload.action==="commit"&&!dropped){
      dropped=true;const response=await route.fetch(),data=await response.json();
      assert.equal(data.ok,true,JSON.stringify(data));assert.equal(data.value.property,"text");receipt=data.value.receipt;
      await route.abort("failed");
    }else if(req?.payload.action==="status"&&dropped){await gate.promise;await route.continue();}
    else await route.continue();
  });
  await a.panel.getByRole("button",{name:"Apply text",exact:true}).click();
  await a.panel.getByText("Adjustment outcome unknown. Check status before continuing.",{exact:true}).waitFor();
  const expected=copyMain.replace("Pay &amp; review 🚀","Saved &amp; checked");assert.equal(await app.read(),expected);
  gate.resolve();const recovered=await settled(app,a.started.command);
  assert.equal(recovered.receipt.transaction,receipt.transaction);assert.equal(recovered.property,"text");
  assert.equal(app.commands.filter(q=>q.payload.action==="commit").length,1);assert.equal((await journal(app)).length,1);
  await app.page.unroute("**/rpc");await app.page.close();await app.runtime.stop();
  const fresh=await studio(t,app.f.root,{state:app.state});const historyResponse=fresh.page.waitForResponse(r=>commandRequest(r.request())?.payload.action==="history");
  await fresh.launch();const historyData=await (await historyResponse).json();
  assert.equal(historyData.ok,true);assert.equal(historyData.value.latest,a.started.command);assert.deepEqual(historyData.value.history,{undo:1,redo:0,undoProperty:"text"});
  await fresh.live.getByRole("region",{name:"Live text adjustment"}).getByText(/Saved text/).waitFor();
  await fresh.live.getByRole("button",{name:"Edit",exact:true}).click();await fresh.frame.locator("#copy").click();
  const reply=await responseFor(fresh,"undo",()=>fresh.button("Undo text adjustment").click());
  assert.equal(reply.state,"verified",JSON.stringify(reply));assert.equal(reply.property,"text");assert.equal(await app.read(),copyMain);
  assert.equal((await journal(app)).length,2);assert.deepEqual(fresh.errors,[]);
});

test("M07e same-final-value external Text mutations revoke rollback ownership",{timeout:90000},async t=>{
  const app=await setup(t,copyMain,{"app.css":copyCSS},0),a=await textPanel(app);
  await a.field.fill("Preview only");await textRendered(app,"Preview only");
  // A write followed by an equal-value write is not our own mutation, even
  // though the final bytes happen to match the draft.
  await currentFrame(app).evaluate(()=>{const node=document.querySelector("#copy").firstChild;node.data="External intermediate";node.data="Preview only";});
  const result=await app.rpc({action:"cancel",command:a.started.command});
  assert.equal(result.ok,true,JSON.stringify(result));assert.equal(result.value.state,"rejected",JSON.stringify(result.value));
  assert.equal(result.value.error.code,"RESET_FAILED");
  await textRendered(app,"Preview only");assert.equal(await app.read(),copyMain);assert.equal((await journal(app)).length,0);
});

test("M07e reusable literal copy offers only explicit shared scope and replays exact bytes",{timeout:120000},async t=>{
  const componentSource='import React from "react";export function Copy(){return <article id="copy">Shared &amp; chosen</article>}';
  const source='import React from "react";import {createRoot} from "react-dom/client";import {Copy} from "./Copy";import "./app.css";createRoot(document.getElementById("root")).render(<main><Copy/><article id="peer">Peer unchanged</article></main>);';
  const app=await setup(t,source,{"Copy.jsx":componentSource,"app.css":copyCSS},0);
  const a=await textPanel(app,"Shared & chosen","#copy","Across the product");
  assert.deepEqual(a.available.scopes,["global"]);
  await a.field.fill("Updated & shared");await textRendered(app,"Updated & shared");
  assert.equal(await app.read("Copy.jsx"),componentSource);assert.equal(await app.read(),source);
  await a.panel.getByRole("button",{name:"Apply text",exact:true}).click();
  const saved=await settled(app,a.started.command);assert.equal(saved.state,"verified",JSON.stringify(saved));
  const expected=componentSource.replace("Shared &amp; chosen","Updated &amp; shared");
  assert.equal(await app.read("Copy.jsx"),expected);assert.equal(await app.read(),source);
  const page=await app.page.context().browser().newPage();
  try{
    await page.goto(app.origin+"/other");await page.locator("#copy").waitFor();
    assert.equal(await page.locator("#copy").textContent(),"Updated & shared");
    assert.equal(await page.locator("#peer").textContent(),"Peer unchanged");
  }finally{await page.close();}
  await selectCurrent(app,0);
  let action=await responseFor(app,"undo",()=>app.button("Undo text adjustment").click());
  assert.equal((await settled(app,action.command)).state,"verified");assert.equal(await app.read("Copy.jsx"),componentSource);await textRendered(app,"Shared & chosen");
  await selectCurrent(app,0);
  action=await responseFor(app,"redo",()=>app.button("Redo text adjustment").click());
  assert.equal((await settled(app,action.command)).state,"verified");assert.equal(await app.read("Copy.jsx"),expected);assert.equal((await journal(app)).length,3);
  assert.deepEqual(app.errors,[]);
});
test("M07e text, numeric sizing and exact mixed history stay property-bound",{timeout:120000},async t=>{
  const source=copyMain.replace('<article id="copy">','<article id="copy" style={{width:300}}>');
  const app=await setup(t,source,{"app.css":copyCSS.replace("width:100%;","")},0);
  const a=await textPanel(app);
  await a.field.fill("Edited copy & emoji 🚀");await textRendered(app,"Edited copy & emoji 🚀");
  await a.panel.getByRole("button",{name:"Apply text",exact:true}).click();assert.equal((await settled(app,a.started.command)).state,"verified");
  const middle=source.replace("Pay &amp; review 🚀","Edited copy &amp; emoji 🚀");assert.equal(await app.read(),middle);
  await selectCurrent(app,0);await app.live.getByLabel("Size property").selectOption("width");
  const available=await responseFor(app,"capabilities",()=>app.button("Adjust width live").click());
  assert.equal(available.state,"available",JSON.stringify(available));assert.equal(available.value,300);
  const panel=app.live.getByRole("region",{name:"Live width adjustment"});
  const b=await responseFor(app,"begin",()=>panel.getByRole("button",{name:"This instance",exact:true}).click());
  assert.equal(b.state,"editing",JSON.stringify(b));await panel.getByLabel("Live width in pixels").fill("320");
  await currentFrame(app).waitForFunction(()=>getComputedStyle(document.querySelector("#copy")).width==="320px");
  await panel.getByRole("button",{name:"Apply width",exact:true}).click();assert.equal((await settled(app,b.command)).state,"verified");
  const final=middle.replace("width:300","width:320");assert.equal(await app.read(),final);
  for(const [action,property,expected] of [["undo","width",middle],["undo","text",source],["redo","text",middle],["redo","width",final]]){
    await selectCurrent(app,0);
    const next=await responseFor(app,action,()=>app.button((action==="undo"?"Undo ":"Redo ")+property+" adjustment").click());
    const result=await settled(app,next.command);assert.equal(result.state,"verified",JSON.stringify(result));assert.equal(result.property,property);
    assert.equal(await app.read(),expected);
  }
  assert.equal((await journal(app)).length,6);assert.deepEqual(app.errors,[]);
});

test("M08 clean rebuild rejects a shifted sibling and masked target, then checks the same receipt read-only", {timeout:90000},async t=>{
  // The runtime deliberately applies a conflicting override after a rebuild.
  const source='import React from "react";import {createRoot} from "react-dom/client";import "./app.css";createRoot(document.getElementById("root")).render(<main><article style={{padding:16}}>Card</article><aside>Keep</aside></main>)';
  const app=await setup(t,source,{"app.css":css+'article[style*="24px"] + aside {transform:translateX(25px)}'},0);
  const started=await begin(app);
  await app.field.fill("24");
  await rendered(app,[24]);
  await app.panel.getByRole("button",{name:"Apply padding",exact:true}).click();
  const saved=await assertSaved(app,started.command);
  assert.equal(saved.state,"saved-unverified",JSON.stringify(saved));
  assert.equal(saved.error.code,"VERIFY_FAILED");
  assert.equal(saved.coverage.peers,1);
  assert.equal(saved.coverage.scope,"instance");
  assert.equal(saved.coverage.viewport.width,await app.frame.locator("body").evaluate(()=>innerWidth));
  assert.equal(saved.verification,"different");
  await rendered(app,[24]);
  assert.equal(await app.read(),source.replace("padding:16","padding:24"));
  const entries=await journal(app);
  assert.equal(entries.length,1);
  const article=app.frame.locator("article");
  await article.evaluate(node=>{
    node.nextElementSibling.style.transform="none";
    node.style.padding="12px";
    const sheet=new CSSStyleSheet();
    sheet.replaceSync("article {padding:24px!important}");
    document.adoptedStyleSheets=[sheet];
  });
  await rendered(app,[24]);
  const again=async()=> (await app.rpc({action:"verifyAgain",command:started.command})).value;
  const masked=await again();
  assert.equal(masked.state,"saved-unverified",JSON.stringify(masked));
  assert.equal(masked.error.code,"VERIFY_FAILED");
  await article.evaluate(node=>{document.adoptedStyleSheets=[];node.style.padding="24px"});
  const repaired=await again();
  assert.equal(repaired.state,"verified",JSON.stringify(repaired));
  assert.deepEqual(repaired.receipt,saved.receipt);
  assert.deepEqual(repaired.history,{undo:1,redo:0});
  assert.deepEqual(await journal(app),entries);
  assert.deepEqual(app.errors,[]);
});

for (const fault of ["syntax","exception","lost target","stale build"]) {
  test("M08 after-save "+fault+" preserves the receipt and history", {timeout:90000},async t=>{
    const app=await setup(t,uniqueMain,{},0);
    const started=await begin(app,"Across the product");
    await app.field.fill("24");
    await rendered(app,[24]);
    let injected=0;
    // Corrupt only the rebuilt module delivered to the preview. The authored
    // file and durable receipt must still describe the real native save.
    await app.page.route(/\/Card\.jsx(?:\?.*)?$/,async route=>{
      const response=await route.fetch();
      const body=await response.text();
      if(await app.read("Card.jsx")===component)return route.fulfill({response});
      injected++;
      if(fault==="syntax")return route.fulfill({response,body:"export const broken = ;"});
      if(fault==="exception")return route.fulfill({response,body:'throw Error("M08 fixture crash");'+body});
      if(fault==="lost target")return route.fulfill({response,body:body.replaceAll("data-quil-site","data-missing-site")});
      return route.fulfill({response,body:body.replaceAll(/"revision":"[a-f0-9]{64}"/g,'"revision":"'+"0".repeat(64)+'"')});
    });
    await app.panel.getByRole("button",{name:"Apply padding",exact:true}).click();
    const saved=await settled(app,started.command);
    assert.ok(injected>0,"fault reached the rebuilt module");
    assert.equal(saved.state,"saved-unverified",JSON.stringify(saved));
    assert.equal(saved.error.code,"VERIFY_FAILED");
    assert.equal(saved.receipt.command,started.command);
    assert.equal(await app.read("Card.jsx"),component.replace("padding=16","padding=24"));
    assert.deepEqual(saved.history,{undo:1,redo:0});
    const entries=await journal(app);
    assert.equal(entries.length,1);
    assert.equal(JSON.parse(entries[0].text).change,saved.receipt.transaction);
    assert.equal(app.commands.filter(x=>x.payload.action==="commit").length,1);
  });
}

test("M09 unavailable readback locks the studio, preserves the pending transaction and only offers status after reopening",{timeout:120000}, async t=>{
  let failed=false;
  const app=await setup(t,uniqueMain,{},0,{transactionCheckpoint(phase){
    if(phase==="readback"){failed=true;throw Object.assign(Error("private"),{code:"EIO"})}
  }});
  const started=await begin(app,"Across the product");
  await app.field.fill("24");
  await rendered(app,[24]);
  await app.panel.getByRole("button",{name:"Apply padding",exact:true}).click();
  const result=await settled(app,started.command);
  assert.ok(failed);
  assert.equal(result.state,"uncertain",JSON.stringify(result));
  assert.equal(result.error.code,"RECOVERY_REQUIRED");
  assert.deepEqual(result.history,{undo:0,redo:0});
  assert.equal(await app.read("Card.jsx"),component.replace("padding=16","padding=24"));
  const entries=await journal(app);
  assert.equal(entries.length,1);
  assert.equal(JSON.parse(entries[0].text).change,result.transaction);
  const status=async panel=>{
    const button=panel.getByRole("button",{name:"Check padding status"});
    await button.waitFor();
    await button.click();
    await panel.getByText("Adjustment outcome unknown. Check status before continuing.",{exact:true}).waitFor();
    assert.equal(await panel.getByRole("button",{name:"Apply padding"}).count(),0);
    assert.equal(await panel.getByRole("button",{name:"Verify padding again"}).count(),0);
    assert.ok(!(await panel.innerText()).includes("private"));
  };
  await status(app.panel);
  assert.equal(app.commands.filter(x=>x.payload.action==="commit").length,1);
  await app.page.close();
  await app.runtime.stop();
  // Same PID is deliberately still alive. A new session must not steal
  // ownership, treat the save as rejected, or offer a second write.
  const reopened=await studio(t,app.f.root,{state:app.state});
  await reopened.launch();
  await status(reopened.live.getByRole("region",{name:"Live padding adjustment"}));
  assert.deepEqual(await journal(app),entries);
  assert.deepEqual(reopened.errors,[]);
});

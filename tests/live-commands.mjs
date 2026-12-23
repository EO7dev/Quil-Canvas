import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fixture, studio } from "./live-support.mjs";

const component = 'import React from "react";export function Card({padding=16}){return <article style={{padding}}>Card</article>}';
const main = 'import React from "react";import {createRoot} from "react-dom/client";import {Card} from "./Card";import "./app.css";createRoot(document.getElementById("root")).render(location.pathname==="/other"?<main><Card/></main>:<main><Card/><Card/><Card padding={8}/></main>)';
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
async function setup(t, source = main, extra = {}) {
  const f = await fixture(t);
  await f.write("Card.jsx", component);
  await f.write("main.jsx", source);
  await f.write("app.css", css);
  for (const [name, text] of Object.entries(extra)) await f.write(name, text);
  const state = await mkdtemp(join(tmpdir(), "quil-command-history-"));
  t.after(() => rm(state, { recursive: true, force: true }));
  const app = await studio(t, f.root, { state });
  const commands = [];
  app.page.on("request", (request) => {
    const item = commandRequest(request);
    if (item) commands.push(item);
  });
  await app.launch();
  await app.live.getByRole("button", { name: "Edit", exact: true }).click();
  await app.frame.locator("article").nth(1).click();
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
  assert.ok(["verified", "saved-unverified"].includes((await settled(app, undo.command)).state));
  assert.equal(await app.read(), main);
  assert.equal(await app.read("Card.jsx"), component);
  assert.deepEqual(await reloadValues(app, "/"), [16, 16, 8]);
  assert.deepEqual(await history(app), { undo: 0, redo: 1 });
  const redo = await responseFor(app, "redo", () => app.button("Redo padding adjustment").click());
  assert.ok(["verified", "saved-unverified"].includes((await settled(app, redo.command)).state));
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
  assert.ok(["verified", "saved-unverified"].includes((await settled(app, undo.command)).state));
  assert.equal(await app.read("card.module.css"), styles);
  assert.equal(await app.read(), source);
  assert.deepEqual(await reloadValues(app, "/"), [16, 16, 8]);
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
  assert.ok(["verified", "saved-unverified"].includes((await settled(app, undo.command)).state));
  assert.equal(await app.read(), main);
  const redo = await responseFor(app, "redo", () => app.button("Redo padding adjustment").click());
  assert.ok(["verified", "saved-unverified"].includes((await settled(app, redo.command)).state));
  assert.equal(await app.read(), main.replace("<Card/><Card/>", "<Card/><Card padding={24}/>"));
  assert.deepEqual(app.errors, []);
});

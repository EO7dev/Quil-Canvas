import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createServer } from "vite";
import { quilVite } from "../runtime/vite-bridge.mjs";
import { fixture, studio } from "./live-support.mjs";
import { connectFrame } from "../src/engine/runtime/frame.ts";
import { inspectionChannel } from "../runtime/inspection-channel.mjs";
const source = `import React from 'react';import {createPortal} from 'react-dom';import {createRoot} from 'react-dom/client';import "./app.css";
window.counts={click:0,submit:0};
function Screen(){
 return <main>
 <button id="open" onClick={()=>document.querySelector("dialog").showModal()}>Open</button>
 <div className="rows">{[1,2,3].map(n=><button key={n} data-quil-key={n} onClick={()=>counts.click++}>Row {n}</button>)}</div>
 <div id="scroll"><div style={{height:350}}><button id="inside">Inside</button></div></div>
 <div id="spinner"/>
 {createPortal(<dialog><form onSubmit={e=>{e.preventDefault();counts.submit++}}>
 <input aria-label="Amount"/><input type="password" aria-label="Secret"/>
 <button type="submit"><span>Pay now</span></button></form></dialog>,document.body)}
 </main>
}
createRoot(document.getElementById("root")).render(<Screen/>);`;
const css = `body{margin:0}button:hover{background:lightblue}button{height:36px;width:100px} .rows{display:flex;gap:4px} dialog{width:280px}input{width:120px}
#scroll{overflow:auto;height:100px}#inside{margin-top:48px}
@keyframes spin{to{transform:rotate(360deg)}}#spinner{animation:spin 3s linear infinite;width:20px;height:20px}
@media(max-width:410px){.rows button{width:90px}}`;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function setup(t, external = false) {
  const f = await fixture(t);
  await f.write("main.jsx", source);
  await f.write("app.css", css);
  const s = await studio(t, f.root);
  const ask = (name, args) => s.runtime.agent(name, args);
  await s.button("Review dev").waitFor();
  await ask("connect");
  if (external) {
    const { options } = await ask("get_context");
    const server = await createServer({
      root: f.root,
      plugins: [quilVite(options)],
      server: { host: "127.0.0.1", port: 0 },
      logLevel: "silent",
    });
    t.after(() => server.close());
    await server.listen();
    const origin = "http://127.0.0.1:" + server.httpServer.address().port;
    await ask("register_runtime", { origin });
    await s.click("Open connected preview");
    await s.live.getByText("Live", { exact: true }).waitFor();
  } else await s.launch();
  await s.frame.locator("#open").waitFor();
  return {
    ...f,
    ...s,
    ask,
    click: (name) => s.live.getByRole("button", { name, exact: true }).click(),
  };
}
// Fit scales the frame and the inspection overlay independently. Measure
// the rendered frame so we can check the overlay against source CSS pixels.
async function previewScale(page) {
  return page.locator(".runtime iframe").evaluate(
    frame => frame.getBoundingClientRect().width / frame.offsetWidth,
  );
}
for (const external of [false, true])
  test(
    "inspect repeated mounts, MCP privacy and revalidation, external=" +
      external,
    async (t) => {
      const { ask, page, click, frame, errors, write, root } = await setup(
        t,
        external,
      );
      const row = frame.locator(".rows button");
      await row.first().click();
      await click("Edit");
      await page
        .locator(".runtime")
        .getByRole("button", { name: "Interact", exact: true })
        .waitFor();
      await row.first().hover();
      await page.locator(".inspect-hover").waitFor();
      await row.first().click();
      await page.locator(".inspect-outline").waitFor();
      const first = await ask("get_selection");
      assert.equal(first.tag, "button");
      assert.ok(first.site);
      await row.nth(1).click();
      const selected = await ask("get_selection");
      assert.equal(selected.site, first.site);
      assert.notEqual(selected.instance, first.instance);
      assert.equal(selected.moving, false);
      assert.equal(
        (await ask("inspect_element", { instance: selected.instance })).bounds
          .width,
        100,
      );
      await assert.rejects(
        ask("inspect_element", { instance: first.instance }),
        /STALE_TARGET/,
      );
      await assert.rejects(
        ask("highlight_element", { instance: first.instance }),
        /STALE_TARGET/,
      );
      assert.equal(
        await ask("highlight_element", { instance: selected.instance }),
        true,
      );
      await page.locator(".inspect-flash").waitFor();
      assert.equal((await ask("get_selection")).instance, selected.instance);
      assert.equal(await row.first().evaluate(() => counts.click), 1);
      const scale = await previewScale(page);
      const startHmr = performance.now();
      await write("app.css", css + "\n.rows button{width:108px}");
      await page.waitForFunction(
        scale => Math.abs(
          document.querySelector(".inspect-outline")?.getBoundingClientRect().width / scale - 108,
        ) < 0.1,
        scale,
      );
      assert.equal((await ask("get_selection")).instance, selected.instance);
      console.log(
        "CSS write to updated outline ms",
        performance.now() - startHmr,
      );
      await row.nth(1).evaluate((el) => el.replaceWith(el.cloneNode(true)));
      await page.locator(".inspect-outline").waitFor({ state: "detached" });
      assert.equal(await ask("get_selection"), null);
      await assert.rejects(
        ask("inspect_element", { instance: selected.instance }),
        /STALE_TARGET/,
      );
      await row.nth(1).click();
      const newId = (await ask("get_selection")).instance;
      assert.notEqual(newId, selected.instance);
      await row.nth(1).evaluate((el) => (el.dataset.quilKey = "other"));
      await page.locator(".inspect-outline").waitFor({ state: "detached" });
      await click("Interact");
      await row.first().click();
      assert.equal(await row.first().evaluate(() => counts.click), 2);
      assert.equal(await readFile(join(root, "main.jsx"), "utf8"), source);
      assert.deepEqual(errors, []);
    },
  );
test("modal portal and form state survive zoom, mode changes and nested selection", async (t) => {
  const { page, frame, ask, click, errors } = await setup(t);
  await page.getByLabel("Viewport width").fill("400");
  await frame.locator("#open").click();
  const amount = frame.getByLabel("Amount"),
    secret = frame.getByLabel("Secret"),
    pay = frame.getByText("Pay now");
  await amount.fill("private-123");
  await secret.fill("private-password");
  await click("Edit");
  await pay.click();
  await page.locator(".inspect-outline").waitFor();
  const selected = await ask("get_selection");
  assert.equal(selected.tag, "span");
  assert.ok(selected.states.includes("dialog"));
  for (const scale of [1, 0.5, 2]) {
    await page.getByLabel("Canvas zoom").selectOption(String(scale));
    const box = await page.locator(".runtime iframe").boundingBox();
    const outline = await page.locator(".inspect-outline").boundingBox(),
      actual = await pay.boundingBox();
    console.log({
      scale,
      box,
      outline,
      actual,
      events: await pay.evaluate(() => counts),
    });
    assert.equal(box.width, 400 * scale);
    for (const k of ["x", "y", "width", "height"])
      assert.ok(Math.abs(outline[k] - actual[k]) < 1);
    assert.equal(await pay.evaluate(() => innerWidth), 400);
    await pay.click();
    assert.equal((await ask("get_selection")).instance, selected.instance);
  }
  await secret.click();
  assert.ok(!JSON.stringify(await ask("get_selection")).includes("private"));
  assert.ok(
    !(await page
      .locator(".inspect-panel")
      .innerText()
      .then((v) => v.includes("private"))),
  );
  await click("Interact");
  assert.equal(await amount.inputValue(), "private-123");
  assert.equal(await secret.inputValue(), "private-password");
  assert.equal(await pay.evaluate(() => counts.submit), 0);
  await pay.click();
  assert.equal(await pay.evaluate(() => counts.submit), 1);
  assert.deepEqual(errors, []);
});
test("scroll, motion, route identity and disconnected agent", async (t) => {
  const { page, frame, ask, click } = await setup(t);
  await click("Edit");
  const item = frame.locator("#inside");
  await item.click();
  await page.locator(".inspect-outline").waitFor();
  const scale = await previewScale(page);
  const y = (await page.locator(".inspect-outline").boundingBox()).y;
  await page.evaluate(() => {
    window.ticks = [];
    function tick() {
      window.ticks.push(performance.timeOrigin + performance.now());
      if (window.ticks.length < 120) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
    const box = document.querySelector(".inspect-outline");
    const observer = new MutationObserver(() => {
      window.moved = performance.timeOrigin + performance.now();
      observer.disconnect();
    });
    observer.observe(box, { attributes: true, attributeFilter: ["style"] });
  });
  const scrollStart = await frame.locator("#scroll").evaluate((el) => {
    el.scrollTop = 20;
    return performance.timeOrigin + performance.now();
  });
  await page.waitForFunction(
    ({y, scale}) => Math.abs(
      (document.querySelector(".inspect-outline").getBoundingClientRect().y - y) / scale + 20,
    ) < 1,
    {y, scale},
  );
  console.log(
    "scroll to outline",
    await page.evaluate(
      (start) => ({
        ms: window.moved - start,
        frames: window.ticks.filter((t) => t >= start && t <= window.moved)
          .length,
      }),
      scrollStart,
    ),
  );
  await frame.locator("#scroll").evaluate((el) => (el.scrollTop = 70));
  await page.waitForFunction(
    scale => Math.abs(
      document.querySelector(".inspect-outline")?.getBoundingClientRect().height / scale - 14,
    ) < 0.1,
    scale,
  );
  await frame.locator("#scroll").evaluate((el) => (el.scrollTop = 20));
  await item.evaluate((el) => (el.style.animation = "spin 5s infinite"));
  await page.getByText("Layout evidence", { exact: true }).click();
  await page.getByText(/Motion · transform/).waitFor();
  const old = await ask("get_view_context");
  await item.evaluate(() => history.pushState({}, "", "?secret=never-forward"));
  await page.locator(".inspect-outline").waitFor({ state: "detached" });
  const context = await ask("get_view_context");
  assert.notEqual(context.routeInstance, old.routeInstance);
  assert.ok(!JSON.stringify(context).includes("never-forward"));
  await ask("disconnect");
  await assert.rejects(ask("get_selection"), /CONNECT_REQUIRED/);
  await click("Edit");
  await frame.locator("#open").click();
  await page.locator(".inspect-outline").waitFor();
});

test("invalid inputs, duplicate messages, old generations, pending navigation, timeout and disposal", async (t) => {
  let port, challenge;
  const server = {
    origin: "http://127.0.0.1:4000",
    session: "s",
    project: "p",
  };
  const events = [],
    messages = [];
  const bridge = connectFrame(
    server,
    {
      postMessage(hello, origin, ports) {
        challenge = hello.challenge;
        port = ports[0];
        port.onmessage = (e) => messages.push(e.data);
      },
    },
    () => {},
    (s) => events.push(s),
  );
  t.after(() => {
    bridge.dispose();
    port.close();
  });
  const doc = crypto.randomUUID(),
    routeInstance = crypto.randomUUID();
  const state = {
    kind: "state",
    doc,
    route: "/",
    state: "live",
    scenarios: [],
    moving: false,
    routeInstance,
  };
  port.postMessage({
    kind: "hello",
    doc,
    challenge,
    inspection: true,
    session: "s",
    project: "p",
  });
  port.postMessage(state);
  await wait(25);
  const frame = (await bridge.current("s")).value;
  const api = bridge.inspection;
  for (const x of [Infinity, -Infinity, NaN, undefined, "a", null])
    assert.equal(
      (await api.hitTest(frame, { x, y: 0 })).error.code,
      "INVALID_INPUT",
    );
  assert.equal((await api.mode("s", "invalid")).error.code, "INVALID_INPUT");
  assert.equal((await api.mode("old", "edit")).error.code, "STALE_TARGET");
  assert.equal(messages.filter((m) => m.kind === "inspection").length, 0);
  const first = api.hitTest(frame, { x: 0, y: 0 });
  await wait(25);
  const query = messages.at(-1);
  const reply = {
    kind: "inspected",
    request: query.request,
    doc,
    routeInstance,
    generation: 1,
    value: null,
  };
  port.postMessage({ ...reply, doc: "prior" });
  port.postMessage(reply);
  port.postMessage({ ...reply, value: { instance: "forged" } });
  assert.deepEqual(await first, { ok: true, value: null });
  const event = {
    kind: "selection",
    doc,
    routeInstance,
    sequence: 2,
    generation: 1,
    lost: false,
    observation: null,
    outline: null,
    hover: null,
    highlight: null,
    mode: "edit",
  };
  port.postMessage({ ...event, outline: { x: NaN } });
  port.postMessage(event);
  port.postMessage({ ...event, sequence: 1 });
  port.postMessage(event);
  await wait(20);
  assert.equal(events.length, 1);
  const late = api.hitTest(frame, { x: 1, y: 1 });
  port.postMessage({
    ...state,
    route: "/other",
    routeInstance: crypto.randomUUID(),
  });
  assert.equal((await late).error.code, "STALE_TARGET");
  assert.equal(
    (await api.hitTest(frame, { x: 0, y: 0 })).error.code,
    "STALE_TARGET",
  );
  const next = (await bridge.current("s")).value;
  const noReply = await api.hitTest(next, { x: 0, y: 0 });
  assert.equal(noReply.error.code, "TIMEOUT");
  assert.ok(noReply.error.nextAction);
  const lost = api.mode("s", "edit");
  bridge.dispose();
  assert.equal((await lost).error.code, "STALE_TARGET");
});

test("inspection channel refuses wrong sessions, replay, leaked fields, overlap and revoked work", async () => {
  const queue = inspectionChannel();
  const a = queue.ask("s", "get_selection");
  await assert.rejects(async () => queue.ask("s", "get_selection"), /BUSY/);
  const query = await queue.exchange("s", "poll");
  const response = JSON.stringify({ request: query.request, value: null });
  await assert.rejects(queue.exchange("old", response), /STALE_TARGET/);
  await queue.exchange("s", response);
  assert.equal(await a, null);
  await assert.rejects(queue.exchange("s", response), /STALE_TARGET/);
  const b = queue.ask("s", "get_selection"),
    rejected = assert.rejects(b, /BRIDGE_UNAVAILABLE/);
  const q = await queue.exchange("s", "poll");
  await queue.exchange(
    "s",
    JSON.stringify({ request: q.request, value: { password: "private" } }),
  );
  await rejected;
  const c = queue.ask("s", "get_view_context");
  queue.reset();
  await assert.rejects(c, /STALE_TARGET/);
});

test("live probe benchmark and stale instance after removal", async (t) => {
  const { page, frame, ask, click } = await setup(t);
  await click("Edit");
  const row = frame.locator(".rows button").first();
  await row.click();
  const agentTimes = [];
  for (let i = 0; i < 30; i++) {
    const start = performance.now();
    assert.equal((await ask("get_selection")).tag, "button");
    agentTimes.push(performance.now() - start);
  }
  console.log("local agent p95 ms", agentTimes.sort((a, b) => a - b)[28]);
  // Exercise the same guest code against actual browser layout without an automation round trip per operation.
  const code = (
    await Promise.all(
      ["identity", "geometry", "playback", "inspection"].map((n) =>
        readFile("runtime/" + n + ".js", "utf8"),
      ),
    )
  ).join("\n");
  const browser = page.context().browser();
  const bench = await browser.newPage();
  await bench.route("http://127.0.0.1:4321/", (r) =>
    r.fulfill({ contentType: "text/html", body: "<main></main>" }),
  );
  await bench.goto("http://127.0.0.1:4321/");
  await bench.addScriptTag({ content: code });
  const results = await bench.evaluate(async () => {
    const main = document.querySelector("main");
    const engine = createInspection(
      () => {},
      () => true,
    );
    engine.start();
    const routeInstance = engine.context().routeInstance;
    const send = (action, data = {}) =>
      engine.request({ action, routeInstance, ...data });
    const results = [];
    for (const count of [100, 1000, 10000]) {
      main.innerHTML = "<button>Row</button>".repeat(count);
      await new Promise((r) => requestAnimationFrame(r));
      const points = [],
        reads = [],
        selects = [];
      send("mode", { mode: "edit" });
      for (let i = 0; i < 105; i++) {
        let start = performance.now();
        const { value: target } = send("point", { x: 12, y: 12 });
        points.push(performance.now() - start);
        start = performance.now();
        const { value: v } = send("inspect", target);
        if (v.tag !== "button" || !v.bounds.width) throw Error("missed target");
        reads.push(performance.now() - start);
        start = performance.now();
        send("select", target);
        selects.push(performance.now() - start);
      }
      const p95 = (values) => values.slice(5).sort((a, b) => a - b)[94];
      results.push({
        count,
        hit: p95(points),
        inspect: p95(reads),
        selection: p95(selects),
      });
      const old = send("point", { x: 12, y: 12 }).value;
      main.firstChild.replaceWith(main.firstChild.cloneNode(true));
      if (send("inspect", old).error !== "STALE_TARGET")
        throw Error("silently changed mount");
      main.replaceChildren();
      main.style.display = "none";
      if (send("point", { x: 12, y: 12 }).value !== null)
        throw Error("empty background");
      main.style.display = "";
    }
    engine.stop();
    return results;
  });
  console.log("guest p95 ms", results);
  assert.equal(results.length, 3);
});
test("opaque nested frame, Escape, disabled controls and SVG", async (t) => {
  const { frame, page, click, ask, errors } = await setup(t);
  await frame.locator("#open").evaluate((el) => {
    el.disabled = true;
    el.parentElement.insertAdjacentHTML(
      "beforeend",
      '<iframe style="width:120px;height:55px" srcdoc="<button>Private</button>"></iframe><svg width="50" height="50"><circle cx="25" cy="25" r="20"/></svg>',
    );
  });
  await click("Edit");
  await page.locator(".inspect-shield").click();
  assert.equal((await ask("get_selection")).tag, "iframe");
  await frame.locator("#open").evaluate((el) =>
    el.ownerDocument.defaultView.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        cancelable: true,
        bubbles: true,
      }),
    ),
  );
  assert.equal((await ask("get_selection")).tag, "main");
  const b = await frame.locator("#open").boundingBox();
  await page.mouse.click(b.x + 10, b.y + 10);
  assert.equal((await ask("get_selection")).tag, "button");
  assert.equal(await frame.locator("dialog").isVisible(), false);
  await frame.locator("circle").click();
  assert.equal((await ask("get_selection")).tag, "circle");
  await click("Interact");
  await page.locator(".inspect-shield").waitFor({ state: "detached" });
  assert.deepEqual(errors, []);
});
test("active tab signals, focus, transformed fixed geometry and unknown business state", async (t) => {
  const { frame, page, click, ask } = await setup(t);
  const tab = frame.locator(".rows button").first();
  await tab.evaluate((el) => {
    el.setAttribute("role", "tab");
    el.setAttribute("aria-selected", "true");
    el.dataset.quilState = "loading";
    Object.assign(el.style, {
      position: "fixed",
      left: "160px",
      top: "90px",
      transform: "translateX(15px)",
    });
  });
  await tab.click();
  await click("Edit");
  await tab.click();
  await page.locator(".inspect-outline").waitFor();
  await page.mouse.move(5, 5);
  await tab.hover({ position: { x: 8, y: 10 } });
  await page.locator(".inspect-hover").waitFor();
  const selected = await ask("get_selection");
  assert.equal(selected.bounds.x, 175);
  assert.equal(selected.bounds.y, 90);
  assert.equal(
    selected.states.includes("hover"),
    await tab.evaluate((el) => el.matches(":hover")),
  );
  for (const signal of ["aria-selected", "loading", "focus"])
    assert.ok(selected.states.includes(signal), signal);
  await tab.evaluate((el) => {
    el.focus();
    el.dataset.quilState = "private-value";
    el.setAttribute("aria-selected", "false");
    el.style.color = "rgb(201, 20, 30)";
  });
  const updated = await ask("get_selection");
  assert.equal(updated.instance, selected.instance);
  assert.ok(updated.states.includes("focus"));
  assert.ok(
    !updated.states.includes("aria-selected") &&
      !updated.states.includes("loading"),
  );
  assert.ok(!JSON.stringify(updated).includes("private-value"));
  assert.ok(updated.context.state > selected.context.state);
  await tab.evaluate((el) => (el.hidden = true));
  await page.locator(".inspect-outline").waitFor({ state: "detached" });
  assert.equal(await ask("get_selection"), null);
});

test("one late source-invalidated reply cannot satisfy a new request", async () => {
  const channel = inspectionChannel();
  const first = channel.ask("s","get_selection");
  const old = await channel.exchange("s","poll");
  channel.reset(true);
  await assert.rejects(first, /STALE_TARGET/);
  const next = channel.ask("s","get_selection");
  const active = await channel.exchange("s","poll");
  const late = JSON.stringify({request:old.request,value:null});
  await assert.rejects(channel.exchange("other",late),/STALE_TARGET/);
  // Only the authenticated HTTP adapter acknowledges this first retired response.
  await assert.rejects(channel.exchange("s",late),e=>e.reason==="STALE_TARGET"&&e.retired===true);
  await assert.rejects(channel.exchange("s",late),e=>e.reason==="STALE_TARGET"&&!e.retired);
  await channel.exchange("s",JSON.stringify({request:active.request,value:null}));
  assert.equal(await next,null);
});

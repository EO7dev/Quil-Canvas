import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fixture, studio } from "./live-support.mjs";
import { scenarioRegistry } from "../runtime/scenarios.mjs";
import { offlineClient } from "../runtime/development.mjs";
import { createServer } from "vite";
import { quilVite } from "../runtime/vite-bridge.mjs";

const sample = {
  id: "payments.empty",
  label: "Empty payments",
  kind: "fixture",
  scope: "page",
  route: "/",
  adapter: "payments",
  fixture: "empty",
  expected: "empty",
};
const temp = async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "quil-states-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
};
test("atomic registration, persistence, tampering, foreign workspace and changed revisions", async (t) => {
  const dir = await temp(t);
  const { registry, id, write } = await fixture(t);
  const lease = () => registry.lease(id);
  const { revision } = lease().resolve("main.jsx");
  const item = { ...sample, dependencies: [{ path: "main.jsx", revision }] };
  const r = scenarioRegistry(lease, dir);
  const add = (...scenarios) => r.run("register_scenarios", { scenarios });
  for (const patch of [
    { script: "alert(1)" },
    { route: "//evil" },
    { route: "/../" },
    { dependencies: [] },
    { adapter: "URL()" },
  ])
    await assert.rejects(add({ ...item, ...patch }), /INVALID_INPUT/);
  await assert.rejects(add(item, item), /DUPLICATE_ID/);
  assert.deepEqual(r.list(), []);
  await add(item);
  assert.equal(scenarioRegistry(lease, dir).list()[0].id, sample.id);
  assert.deepEqual(
    scenarioRegistry(() => ({ ...lease(), root: "other" }), dir).list(),
    [],
  );
  await write("main.jsx", "export default 1");
  await assert.rejects(add({ ...item, id: "new" }));
  await registry.port.rescan(id);
  assert.equal(r.list()[0].stale, true);
  await assert.rejects(
    r.run("activate_scenario", { id: item.id }),
    /STALE_REVISION/,
  );
  await r.run("remove_scenario", { id: item.id });
  assert.deepEqual(r.list(), []);
});
test("held offline requests abort on reset and never fall through", async () => {
  const controller = new AbortController();
  const client = offlineClient(
    [
      { path: "/payments", hold: true },
      { path: "/error", status: 503, body: { failed: true } },
    ],
    controller.signal,
  );
  for (const path of ["https://example.org", "/other"])
    await assert.rejects(client(path), /OFFLINE_ONLY/);
  await assert.rejects(client("/payments", { method: "POST" }), /OFFLINE_ONLY/);
  assert.equal((await client("/error")).status, 503);
  const held = client("/payments");
  controller.abort();
  await assert.rejects(held, /abort/i);
});
const source = `import {installCases} from "./development.mjs";
const root=document.getElementById("root");
root.innerHTML='<section><article data-quil-evidence="ready">Ready</article><div class="grid"><button>Open</button></div><div class="rows"><div data-payment-id="a"><button>First</button></div><div data-payment-id="b"><button>Second</button></div></div></section>';
const label=root.querySelector("article");
import "./app.css";
installCases("payments",["empty","wrong","broken","loading"].map(fixture=>({fixture,id:"payments."+fixture,kind:fixture==="loading"?"network":"fixture",expected:fixture,data:fixture,responses:[{path:"/pending",hold:true}]})),{
 read:()=>label.dataset.quilEvidence,
 render({data,client,signal}){
 if(data==="loading")client("/pending").catch(()=>{window.cancelled=signal.aborted});
 label.dataset.quilEvidence=data==="wrong"?"other":data;
 label.textContent=data;
 return true;
 },
 restore(old){if(label.textContent==="broken")return false;label.dataset.quilEvidence=old;label.textContent="Ready";return true;}
});`;
for (const external of [false, true])
  test(
    "scenario lifecycle, identity and layout in a real frame, external=" +
      external,
    async (t) => {
      const { root, write } = await fixture(t);
      await write("main.jsx", source);
      await write("development.mjs", await readFile("runtime/development.mjs"));
      await write(
        "app.css",
        ".grid{display:grid;grid-template-columns:50px 100px 120px;grid-template-rows:40px;gap:10px}.grid button{grid-column:2 / span 2}",
      );
      const { runtime, frame, page, live, launch, click, button, errors } =
        await studio(t, root, { state: await temp(t) });
      const ask = (...args) => runtime.agent(...args);
      await button("Review dev").waitFor();
      await ask("connect");
      const { files, options } = await ask("get_context");
      const { revision } = files.find((f) => f.path === "main.jsx");
      const dependencies = [{ path: "main.jsx", revision }];
      const scenarios = ["empty", "wrong", "broken", "loading"].map(
        (fixture) => ({
          ...sample,
          dependencies,
          fixture,
          id: "payments." + fixture,
          kind: fixture === "loading" ? "network" : "fixture",
          label: fixture === "empty" ? sample.label : fixture,
          expected: fixture,
        }),
      );
      await ask("register_scenarios", { scenarios });
      await ask("register_identity", {
        id: "payments.record",
        attribute: "data-payment-id",
        dependencies,
      });
      assert.equal((await ask("get_state_context")).cases.length, 5);
      const checkStarted = Promise.withResolvers();
      let delayCheck = false;
      if (external) {
        const server = await createServer({
          root,
          plugins: [
            {
              name: "test-health-race",
              configureServer(server) {
                server.middlewares.use((req, res, next) => {
                  if (delayCheck && req.url === "/") {
                    delayCheck = false;
                    checkStarted.resolve();
                    setTimeout(next, 150);
                  } else next();
                });
              },
            },
            quilVite(options),
          ],
          server: { host: "127.0.0.1", port: 0 },
          logLevel: "silent",
        });
        t.after(() => server.close());
        await server.listen();
        await ask("register_runtime", {
          origin: "http://127.0.0.1:" + server.httpServer.address().port,
        });
        await click("Open connected preview");
      } else await launch();
      await button("Empty payments").waitFor();
      const play = (fixture) =>
        ask("activate_scenario", { id: "payments." + fixture });
      const reset = (fixture) =>
        ask("reset_scenario", { id: "payments." + fixture });
      await assert.rejects(play("wrong"), /UNVERIFIED/);
      assert.equal(await frame.locator("article").innerText(), "Ready");
      assert.equal(await play("empty"), "verified");
      assert.equal(await ask("verify_scenario", { id: sample.id }), "verified");
      await button("Play transition").waitFor();
      await click("Play transition");
      await button("Reset playback").waitFor();
      await click("Replay");
      await click("Reset playback");
      await button("Play transition").waitFor();
      assert.equal(await ask("verify_scenario", { id: sample.id }), "verified");
      await assert.rejects(play("loading"), /BUSY/);
      await assert.rejects(reset("loading"), /STALE_TARGET/);
      assert.equal(await reset("empty"), "restored");
      assert.equal(await play("loading"), "verified");
      await reset("loading");
      assert.ok(
        await frame.locator("article").evaluate(() => window.cancelled),
      );
      await live.getByRole("button", { name: "Edit", exact: true }).click();
      await frame.locator(".grid button").click();
      // Changing or invalidating a selection can remount the disclosure.
      const expectEvidence = async pattern => {
        const summary = live.getByText("Layout evidence", { exact: true });
        await summary.waitFor();
        if (!await summary.evaluate(el => el.parentElement.open)) await summary.click();
        await live.getByText(pattern).waitFor();
      };
      await expectEvidence(/Cell · 230 × 40/);
      await frame
        .locator(".grid")
        .evaluate((el) => (el.style.transform = "rotate(1deg)"));
      await expectEvidence(/Geometry · approximate/);
      assert.equal(await live.getByText(/Cell ·/).count(), 0);
      await live.locator(".inspect-outline polygon").waitFor();
      await frame
        .locator(".grid")
        .evaluate((el) => (el.style.transform = "none"));
      await frame.locator(".grid button").evaluate((el) => {
        window.localMotion = el.animate([{ opacity: 1 }, { opacity: 0.5 }], {
          duration: 500,
          iterations: Infinity,
        });
        window.otherMotion = document
          .querySelector("article")
          .animate([{ opacity: 1 }, { opacity: 0.9 }], {
            duration: 1000,
            iterations: Infinity,
          });
      });
      await click("Pause motion");
      await button("Resume motion").waitFor();
      assert.deepEqual(
        await frame
          .locator("article")
          .evaluate(() => [localMotion.playState, otherMotion.playState]),
        ["paused", "running"],
      );
      await click("Resume motion");
      await button("Pause motion").waitFor();
      assert.equal(
        await frame.locator("article").evaluate(() => localMotion.playState),
        "running",
      );
      const first = frame.getByText("First", { exact: true });
      await first.click();
      await expectEvidence(/Identity · declared/);
      const prior = await ask("get_selection");
      await first.evaluate((el) => {
        el.parentElement.dataset.paymentId = "b";
        el.parentElement.dataset.paymentId = "a";
      });
      await live.locator(".inspect-outline").waitFor({ state: "detached" });
      await assert.rejects(
        ask("inspect_element", { instance: prior.instance }),
        /STALE_TARGET/,
      );
      await first.evaluate((el) => (el.parentElement.dataset.paymentId = "b"));
      await first.click();
      await expectEvidence(/Identity · uncertain/);
      await live.getByRole("button", { name: "Interact", exact: true }).click();
      await ask("disconnect");
      await click("Empty payments");
      await frame.getByText("empty", { exact: true }).waitFor();
      await click("Reset scenario");
      await frame.getByText("Ready").waitFor();
      await button("Reset scenario").waitFor({ state: "detached" });
      if (external) {
        delayCheck = true;
        await Promise.race([
          checkStarted.promise,
          new Promise((_, reject) =>
            setTimeout(() => reject(Error("no health probe")), 4500).unref(),
          ),
        ]);
      }
      await ask("connect");
      assert.equal(await play("broken"), "verified");
      await assert.rejects(reset("broken"), /RESET_FAILED/);
      await assert.rejects(play("empty"), /RESET_FAILED/);
      assert.deepEqual(errors, []);
      assert.equal(await readFile(join(root, "main.jsx"), "utf8"), source);
    },
  );

test("provider refusal, hidden evidence, missing render, concurrent activation, cancellation and dishonest rollback", async (t) => {
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.setContent(
    '<article data-quil-evidence="original">Original</article>',
  );
  await page.addScriptTag({
    content: await readFile("runtime/playback.js", "utf8"),
  });
  const results = await page.evaluate(async () => {
    const el = document.querySelector("article");
    const s = {
      id: "orders",
      version: "v1",
      route: location.pathname,
      kind: "props",
      adapter: "app",
      fixture: "case",
      expected: "visible",
    };
    const play = createPlayback(() => {});
    const activate = () =>
      play.run({ action: "activate_scenario", scenario: s });
    const list = [];
    list.push(await activate());
    const provider = {
      cases: [s],
      offline: true,
      capture: () => el.dataset.quilEvidence,
      apply() {
        el.dataset.quilEvidence = "visible";
        return true;
      },
      restore(snapshot) {
        el.hidden = false;
        el.dataset.quilEvidence = snapshot;
        return true;
      },
    };
    window.__quilOfflineCases = new Map([["app", provider]]);
    list.push(
      await play.run({
        action: "activate_scenario",
        scenario: { ...s, route: "/wrong" },
      }),
    );
    const pending = activate();
    list.push(await activate());
    play.reconcile([]);
    list.push(await pending);
    for (const apply of [
      () => {
        throw Error("fault");
      },
      () => Promise.reject(Error("async")),
      () => true,
      () => {
        el.hidden = true;
        el.dataset.quilEvidence = "visible";
        return true;
      },
    ]) {
      provider.apply = apply;
      list.push(await activate());
      if (el.dataset.quilEvidence !== "original" || el.hidden)
        throw Error("did not restore");
    }
    provider.apply = () => {
      el.dataset.quilEvidence = "visible";
      return true;
    };
    list.push(await activate());
    const resetting = play.run({ action: "reset_scenario", scenario: s });
    list.push(await activate());
    list.push(await resetting);
    list.push(await activate());
    provider.restore = () => {
      el.dataset.quilEvidence = "other";
      return true;
    };
    list.push(await play.run({ action: "reset_scenario", scenario: s }));
    list.push(await activate());
    const other = createPlayback(() => {});
    list.push(await other.run({ action: "activate_scenario", scenario: s }));
    window.__quilOfflineCases.set("app", { ...provider });
    list.push(await other.run({ action: "verify_scenario", scenario: s }));
    list.push(await other.run({ action: "reset_scenario", scenario: s }));
    if (el.dataset.quilEvidence !== "visible")
      throw Error("stale provider was called");
    return list.map((r) => r.error ?? r.value);
  });
  assert.deepEqual(results, [
    "UNSUPPORTED",
    "WRONG_ROUTE",
    "BUSY",
    "UNVERIFIED",
    "UNVERIFIED",
    "UNVERIFIED",
    "UNVERIFIED",
    "UNVERIFIED",
    "verified",
    "BUSY",
    "restored",
    "verified",
    "RESET_FAILED",
    "RESET_FAILED",
    "verified",
    "UNVERIFIED",
    "RESET_FAILED",
  ]);
  assert.deepEqual(errors, []);
});

test("React StrictMode, batched state restoration and unmounted provider", async (t) => {
  const { root, write } = await fixture(t);
  await write("development.mjs", await readFile("runtime/development.mjs"));
  await write(
    "main.jsx",
    `import React,{useState,useEffect,StrictMode} from 'react';
 import {createRoot} from 'react-dom/client';
 import {installCases} from './development.mjs';import './app.css';
 function Payments(){
 const [state,set]=useState("ready");
 useEffect(()=>installCases("payments",[{id:"payments.empty",kind:"fixture",expected:"empty",fixture:"empty"}],{
 read:()=> "ready",render(){set("empty");return true},restore(value){set(value);return true}
 }),[]);
 return <article data-quil-evidence={state}>{state}</article>
 }
 function App(){const [show,set]=useState(true);return <main><button onClick={()=>set(false)}>Unmount</button>{show&&<Payments/>}</main>}
 createRoot(document.querySelector("#root")).render(<StrictMode><App/></StrictMode>)`,
  );
  const { runtime, launch, button, frame, errors, live } = await studio(
    t,
    root,
    {
      state: await temp(t),
    },
  );
  await button("Review dev").waitFor();
  await runtime.agent("connect");
  const { files } = await runtime.agent("get_context");
  const { path, revision } = files.find((f) => f.path === "main.jsx");
  await runtime.agent("register_scenarios", {
    scenarios: [{ ...sample, dependencies: [{ path, revision }] }],
  });
  await launch();
  await button(sample.label).waitFor();
  const id = sample.id;
  for (let i = 0; i < 3; i++) {
    assert.equal(await runtime.agent("activate_scenario", { id }), "verified");
    assert.equal(await frame.locator("article").innerText(), "empty");
    await live.getByRole("button", { name: "Edit", exact: true }).click();
    await frame.locator("article").click();
    const { instance } = await runtime.agent("get_selection");
    const args = { instance, property: "width" };
    const layout=await runtime.agent("assess_layout_change",{...args,value:120});
    assert.equal(layout.assessment.measurement,"simulated");
    assert.equal(layout.assessment.measured,120);
    const result = await runtime.agent("explain_property", args);
    assert.equal(result.conditional, false);
    assert.equal(result.editable, false);
    assert.equal(await runtime.agent("reset_scenario", { id }), "restored");
    await assert.rejects(runtime.agent("assess_layout_change",{...args,value:120}),/STALE_TARGET/);
    await assert.rejects(
      runtime.agent("get_impact", { ...args, trace: result.trace }),
      /STALE_TARGET/,
    );
    await live.getByRole("button", { name: "Interact", exact: true }).click();
    assert.equal(await frame.locator("article").innerText(), "ready");
  }
  await frame.getByText("Unmount").click();
  await frame.locator("article").waitFor({ state: "detached" });
  await assert.rejects(
    runtime.agent("activate_scenario", { id }),
    /UNSUPPORTED/,
  );
  assert.deepEqual(errors, []);
});

test("delayed render and reset survive a status poll and restore exactly once", async t => {
  const {root,write} = await fixture(t);
  await write("development.mjs",await readFile("runtime/development.mjs"));
  await write("main.jsx",`
    import {installCases} from "./development.mjs";
    const node=document.createElement("article");
    node.dataset.quilEvidence="ready";
    node.textContent="Ready";
    document.querySelector("#root").appendChild(node);
    window.applies=window.restores=0;
    installCases("payments",[{id:"payments.empty",kind:"fixture",fixture:"empty",expected:"empty",data:"empty"}], {
      read:()=>node.dataset.quilEvidence,
      render({data, signal}){
        window.applies++;
        setTimeout(()=>{if(!signal.aborted)node.dataset.quilEvidence=data},850);
        return true;
      },
      restore(old){
        window.restores++;
        setTimeout(()=>{node.dataset.quilEvidence=old},400);
        return true;
      }
    });
  `);
  const {runtime,button,live,frame,launch,click}=await studio(t,root,{state:await temp(t)});
  await button("Review dev").waitFor();
  await runtime.agent("connect");
  const {files}=await runtime.agent("get_context");
  const {revision}=files.find(x=>x.path==="main.jsx");
  await runtime.agent("register_scenarios",{scenarios:[{...sample,dependencies:[{path:"main.jsx",revision}]}]});
  await launch();
  await click(sample.label);
  await live.getByText("Scenario · verified",{exact:true}).waitFor();
  const article=frame.locator("article");
  assert.equal(await article.getAttribute("data-quil-evidence"),"empty");
  await click("Reset scenario");
  await button("Reset scenario").waitFor({state:"hidden"});
  assert.deepEqual(await article.evaluate(node=>[node.dataset.quilEvidence,window.applies,window.restores]),["ready",1,1]);
});

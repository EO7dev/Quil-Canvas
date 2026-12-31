import {
  componentTools,
  motionTools,
} from "../src/engine/inspection/component-tools.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { fixture, studio, ok } from "./live-support.mjs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
const code = `import React from "react";
import {createRoot} from "react-dom/client";
import {motion,animate} from "framer-motion";
window.makeAnimation=()=>animate(0,100,{duration:5,autoplay:false});
import {ArrowRight} from "lucide-react";
import {cva} from "class-variance-authority";
import "./app.css";
const style=cva("btn",{variants:{variant:{outline:"border",solid:"solid"}}});
function Button({variant,children}){return <motion.button style={{width:200}} className={style({variant})} whileHover={{scale:1.1}} transition={{duration:0.08}}>{children}</motion.button>}
createRoot(document.getElementById("root")).render(<><Button variant="outline"><ArrowRight size={24}/></Button><ArrowRight size={18}/></>)`;
test("owned Vite app, actual Motion, CVA and Lucide, transport, commit, stale changes and history", async (t) => {
  const { root, write } = await fixture(t);
  await write("main.jsx", code);
  await write(
    "app.css",
    "button svg{width:16px;height:16px} .solid{color:red}",
  );
  const { page, frame, launch } = await studio(t, root);
  const { rpc, session } = await connect(page, launch);
  const scan = ok(await rpc({ op: "scan" }));
  const icon = scan.rows.find((x) => x.kind === "icon");
  assert.equal(icon.available, true);
  const btn = frame.locator("button");
  await btn.waitFor();
  const guest = page.frames().find((f) => f.parentFrame() === page.mainFrame());
  await guest.addScriptTag({
    content:
      (await readFile("runtime/scenes.js", "utf8")) +
      "\n" +
      (await readFile("runtime/transport.js", "utf8")) +
      ";window.testClock=createTransport()",
  });
  const run = (input) =>
    guest.evaluate(
      (input) => window.testClock.run(document.querySelector("button"), input),
      input,
    );
  const desc = await guest.evaluate(() =>
    window.testClock.run(document.querySelector("svg"), { op: "describe" }),
  );
  const svg = desc.geometry.icon;
  assert.equal(desc.evidence.output.width.unopposed, "button svg");
  assert.equal(svg.width, "24");
  assert.equal(svg.computedWidth, "16px");
  await guest.evaluate(() => {
    window.clicks = 0;
    document.querySelector("button").onclick = () => window.clicks++;
  });
  let clock = await run({
    op: "open",
    simulation: {
      frames: [{ transform: "scale(1)" }, { transform: "scale(1.1)" }],
      durationMs: 100,
    },
  });
  let seq = 0;
  const command = (op, args = {}) =>
    run({ op, id: clock.id, epoch: clock.epoch, sequence: ++seq, ...args });
  const end = await command("seek", { ms: 100 });
  assert.equal(end.geometry.layout[2], 200);
  assert.equal(end.isolated, true);
  assert.equal(await btn.evaluate((b) => b.getAnimations().length), 0);
  assert.equal(await btn.evaluate((b) => b.getBoundingClientRect().width), 200);
  assert.ok(Math.abs(end.geometry.visual[2] - 220) < 0.1);
  await assert.rejects(command("seek", { ms: 5, sequence: 1 }), /STALE_TARGET/);
  const previous = clock;
  clock = await command("replay");
  assert.ok(clock.epoch > previous.epoch);
  await assert.rejects(
    command("pause", { epoch: previous.epoch }),
    /STALE_TARGET/,
  );
  await page.waitForTimeout(180);
  assert.equal((await command("sample")).state, "finished");
  await command("reverse");
  await command("pause");
  await command("rate", { factor: 0.25 });
  await command("loop", { enabled: true, fromMs: 10, toMs: 80 });
  await command("step", { frames: 1, fps: 60 });
  await command("reset");
  assert.equal(await guest.evaluate(() => window.clicks), 0);
  assert.equal((await run({ op: "describe" })).geometry.visual[2], 200);
  await btn.hover();
  await page.waitForTimeout(250);
  assert.ok(
    Math.abs((await run({ op: "describe" })).geometry.visual[2] - 220) < 0.5,
  );
  await page.mouse.move(0, 0);
  await page.waitForTimeout(250);
  await guest.evaluate(() => {
    window.anim = document
      .querySelector("button")
      .animate([{ opacity: 1 }, { opacity: 0.2 }], {
        duration: 5000,
        iterations: Infinity,
      });
    window.anim.pause();
    window.anim.currentTime = 300;
  });
  await page.waitForTimeout(100);
  const tracks = (await run({ op: "describe" })).tracks;
  clock = await run({
    op: "open",
    targetIds: tracks
      .filter((x) => x.channels.includes("opacity"))
      .map((x) => x.id),
    windowMs: 1000,
  });
  await command("seek", { ms: 850 });
  await command("dispose");
  assert.equal(
    await guest.evaluate(() => {
      const ms = window.anim.currentTime;
      window.anim.cancel();
      return ms;
    }),
    300,
  );
  const driver = await guest.evaluate(async () => {
    const el = document.querySelector("button");
    const control = window.makeAnimation();
    control.pause();
    control.time = 0.2;
    const controller = createTransport(
      () => true,
      () => control,
    );
    const track = controller
      .run(el, { op: "describe" })
      .tracks.find((t) => t.driver === "motion");
    const state = controller.run(el, { op: "open", targetIds: [track.id] });
    controller.run(el, { ...state, op: "seek", ms: 600, sequence: 1 });
    const sampled = control.time;
    controller.dispose();
    const reset = control.time;
    control.stop();
    return { sampled, reset, driver: state.driver };
  });
  assert.deepEqual(driver, { sampled: 0.6, reset: 0.2, driver: "motion" });
  await page.emulateMedia({ reducedMotion: "reduce" });
  clock = await run({
    op: "open",
    simulation: { frames: [{ opacity: 0 }, { opacity: 1 }], durationMs: 100 },
  });
  await assert.rejects(command("play"), /UNSUPPORTED/);
  await command("reset");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const files = ["identity", "geometry", "playback", "inspection"];
  await guest.addScriptTag({
    content: (
      await Promise.all(
        files.map((f) => readFile("runtime/" + f + ".js", "utf8")),
      )
    ).join("\n"),
  });
  const instance = await guest.evaluate(() => {
    const engine = createInspection(
      () => {},
      () => true,
    );
    engine.start();
    window.stopBench = () => engine.stop();
    window.dispatchBench = (action, data) =>
      engine.request({
        action,
        routeInstance: engine.context().routeInstance,
        ...data,
      });
    dispatchBench("mode", { mode: "edit" });
    const r = document.querySelector("button").getBoundingClientRect();
    const hit = dispatchBench("point", { x: r.left + 8, y: r.top + 5 }).value;
    dispatchBench("select", hit);
    return hit.instance;
  });
  const tools = componentTools(
    { components: (s, q) => rpc(JSON.parse(q)) },
    session,
    {
      transport: async (instance, input) => {
        const out = await guest.evaluate(
          (data) => dispatchBench("transport", data),
          { instance, input },
        );
        return out.error
          ? { ok: false, error: { code: out.error, message: out.error } }
          : { ok: true, value: out.value };
      },
    },
    instance,
  );
  const view = await tools.describe();
  const motion = scan.rows.find((x) => x.kind === "motion");
  const simulation = motionTools.simulate(
    { scale: 1 },
    motion.props.whileHover,
    motion.props.transition,
  );
  await tools.open({ target: view.geometry.target, simulation });
  assert.ok(
    Math.abs(
      (await tools.send({ op: "seek", ms: 80 })).geometry.visual[2] - 220,
    ) < 0.5,
  );
  await guest.evaluate(() => dispatchBench("select", { instance: null }));
  await assert.rejects(tools.send({ op: "play" }), /STALE_TARGET/);
  assert.equal(
    await guest.evaluate(() => {
      stopBench();
      return document.querySelector("button").offsetWidth;
    }),
    200,
  );
  assert.equal((await tools.source({ op: "scan", kind: "icon" })).total, 2);
  const source = () => readFile(join(root, "main.jsx"), "utf8");
  assert.equal(await source(), code);
  const plan = ok(
    await rpc({
      op: "plan",
      version: scan.version,
      edit: { id: icon.id, scope: "site", action: "swap", value: "Check" },
    }),
  );
  const commit = { op: "commit", token: plan.token, confirm: true };
  const result = ok(await rpc(commit));
  assert.deepEqual(ok(await rpc(commit)), result);
  assert.match(await source(), /<Check size=\{24\}/);
  await frame.locator("button svg.lucide-check").waitFor();
  assert.equal(
    await frame.locator("#root > svg.lucide-arrow-right").count(),
    1,
  );
  const undone = ok(
    await rpc({ op: "undo", token: result.undo, confirm: true }),
  );
  assert.equal(await source(), code);
  await frame.locator("button svg.lucide-arrow-right").waitFor();
  const redone = ok(
    await rpc({ op: "redo", token: undone.redo, confirm: true }),
  );
  await frame.locator("button svg.lucide-check").waitFor();
  const change = async (kind, patch) => {
    const view = ok(await rpc({ op: "scan" }));
    const id = view.rows.find((r) => r.kind === kind).id;
    const proposal = ok(
      await rpc({
        op: "plan",
        version: view.version,
        edit: { scope: "site", id, ...patch },
      }),
    );
    return ok(
      await rpc({ op: "commit", confirm: true, token: proposal.token }),
    );
  };
  await change("component", {
    action: "choice",
    key: "variant",
    value: "solid",
  });
  await frame.locator("button.solid").waitFor();
  const reloaded = page.waitForEvent("framenavigated", {
    predicate: (f) => f.parentFrame() === page.mainFrame(),
  });
  const final = await change("motion", {
    action: "channel",
    key: "whileHover",
    path: ["scale"],
    value: 1.2,
  });
  await reloaded;
  await frame.locator("button.solid").waitFor();
  await btn.hover();
  await frame.locator("button").evaluate(async (b) => {
    const start = performance.now();
    while (Math.abs(b.getBoundingClientRect().width - 240) > 1) {
      if (performance.now() - start > 3000)
        throw Error("hover did not reach 240px");
      await new Promise(requestAnimationFrame);
    }
  });
  assert.ok(redone.transaction);
  await writeFile(join(root, "app.css"), "svg{color:orange}");
  assert.equal(
    (await rpc({ op: "undo", token: final.undo, confirm: true })).ok,
    false,
  );
  await frame
    .locator("button svg")
    .evaluate((el) => getComputedStyle(el).color);
  await page.waitForTimeout(450);
});

async function connect(page, launch) {
  const response = page.waitForResponse(
    (r) =>
      r.url().endsWith("/rpc") && r.request().postDataJSON()[0] === "launch",
  );
  await launch();
  const reply = await response,
    session = ok(await reply.json()).session;
  const rpc = async (input) => {
    const headers = await reply.request().allHeaders();
    const r = await fetch(reply.url(), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-quil-version": "0.12",
        origin: new URL(reply.url()).origin,
        authorization: headers.authorization,
      },
      body: JSON.stringify(["components", session, JSON.stringify(input)]),
    });
    assert.equal(r.status, 200);
    return r.json();
  };
  return { rpc, session };
}
test("Orbit Finance brand glyph replacement preserves navigation and exact authored source", async (t) => {
  const f = await fixture(t);
  for (const name of [
    "index.html",
    "app.css",
    "main.jsx",
    "SplitBill.jsx",
    "split-bill.css",
    "flows.jsx",
    "fixtures.js",
    "scenes.json",
  ])
    await f.write(name, await readFile("practice/" + name));
  const { page, launch, frame } = await studio(t, f.root);
  const { rpc } = await connect(page, launch);
  const view = ok(await rpc({ op: "scan", kind: "icon", search: "Orbit" }));
  const icon = view.rows.find(
    (x) => x.file === "main.jsx" && x.icon === "Orbit",
  );
  assert.ok(icon.anchor);
  assert.equal(
    await frame.locator("a.brand").first().getAttribute("data-quil-site"),
    icon.anchor,
  );
  const original = await readFile("practice/main.jsx");
  const plan = ok(
    await rpc({
      op: "plan",
      version: view.version,
      edit: { scope: "site", id: icon.id, action: "swap", value: "Globe" },
    }),
  );
  const result = ok(
    await rpc({ op: "commit", token: plan.token, confirm: true }),
  );
  await frame
    .locator("a.brand .lucide-globe")
    .first()
    .waitFor({ state: "attached" });
  assert.ok((await frame.locator("nav a").count()) > 1);
  ok(await rpc({ op: "undo", token: result.undo, confirm: true }));
  await frame
    .locator("a.brand .lucide-orbit")
    .first()
    .waitFor({ state: "attached" });
  assert.deepEqual(await readFile(join(f.root, "main.jsx")), original);
});
if (process.env.QUIL_SHADCN_FIXTURE)
  test("upstream shadcn Button, slotted anchor, Radix portal, focus and CVA source choice", async (t) => {
    const { symlink } = await import("node:fs/promises");
    const { createHash } = await import("node:crypto");
    const path = process.env.QUIL_SHADCN_FIXTURE;
    const raw = await readFile(join(path, "button.tsx"), "utf8");
    assert.equal(
      createHash("sha256").update(raw).digest("hex"),
      "79dd6f75f8136394442202d6b8b922fb269eaad0a5dba579397c9d5b41f893bb",
    );
    const f = await fixture(t, { missing: true });
    await symlink(
      join(path, "node_modules"),
      join(f.root, "node_modules"),
      "dir",
    );
    await f.write(
      "package.json",
      JSON.stringify({
        ...JSON.parse(f.pkg),
        dependencies: JSON.parse(await readFile(join(path, "package.json")))
          .dependencies,
      }),
    );
    await f.write("button.tsx", raw.replace('from "cn"', 'from "./cn"'));
    await f.write(
      "cn.js",
      'import {clsx} from "clsx";import {twMerge} from "tailwind-merge";export function cn(...args){return twMerge(clsx(...args))}',
    );
    await f.write(
      "main.jsx",
      `import React from "react";
 import {createRoot} from "react-dom/client";
 import {Button} from "./button";
 import {Dialog} from "radix-ui";
 import {ArrowRight} from "lucide-react";
 createRoot(document.getElementById("root")).render(<>
 <Dialog.Root><Dialog.Trigger asChild><Button variant="outline"><ArrowRight/>Settings</Button></Dialog.Trigger>
 <Dialog.Portal><Dialog.Content><Dialog.Title>Settings</Dialog.Title><Dialog.Description>Edit settings</Dialog.Description><Dialog.Close>Done</Dialog.Close></Dialog.Content></Dialog.Portal></Dialog.Root>
 <Button asChild variant="outline"><a href="#account">Account</a></Button></>)`,
    );
    const { page, launch, frame } = await studio(t, f.root);
    const { rpc } = await connect(page, launch);
    const trigger = frame.getByRole("button", { name: "Settings" });
    await trigger.click();
    await frame.getByRole("dialog").waitFor();
    await page.keyboard.press("Escape");
    await frame.getByRole("dialog").waitFor({ state: "detached" });
    assert.equal(
      await trigger.evaluate((n) => document.activeElement === n),
      true,
    );
    const view = ok(await rpc({ op: "scan" }));
    const call = view.rows.find((r) => r.name === "Button" && !r.props.asChild);
    assert.ok(call.proven.includes("variant"));
    assert.ok(view.rows.some((r) => r.kind === "primitive" && r.portal));
    const plan = ok(
      await rpc({
        op: "plan",
        version: view.version,
        edit: {
          action: "choice",
          key: "variant",
          value: "destructive",
          scope: "site",
          id: call.id,
        },
      }),
    );
    const result = ok(
      await rpc({ op: "commit", token: plan.token, confirm: true }),
    );
    await frame.locator('button[data-variant="destructive"]').waitFor();
    assert.equal(await frame.locator('a[data-variant="outline"]').count(), 1);
    ok(await rpc({ op: "undo", token: result.undo, confirm: true }));
    await frame.locator('button[data-variant="outline"]').waitFor();
  });
if (process.env.QUIL_COMPONENT_NEXT)
  for (const [router, bundler] of [
    ["app", "turbopack"],
    ["pages", "webpack"],
  ]) {
    test(
      "Next " + router + " " + bundler + " icon and motion ownership",
      { timeout: 115000 },
      async (t) => {
        const { symlink, mkdir } = await import("node:fs/promises");
        const { root, pkg, write } = await fixture(t, { missing: true });
        await symlink(
          process.env.QUIL_COMPONENT_NEXT,
          join(root, "node_modules"),
          "dir",
        );
        await write(
          "package.json",
          JSON.stringify({
            ...JSON.parse(pkg),
            scripts: { dev: "next dev --" + bundler },
            dependencies: {
              next: "*",
              react: "*",
              "react-dom": "*",
              "framer-motion": "*",
              "lucide-react": "*",
            },
          }),
        );
        await mkdir(join(root, router));
        if (router === "app")
          await write(
            "app/layout.jsx",
            "export default function Layout({children}){return <html><body>{children}</body></html>}",
          );
        const file = router === "app" ? "app/page.jsx" : "pages/index.jsx";
        const code = `"use client";
    import {ArrowRight} from "lucide-react";
    import {motion} from "framer-motion";
    import {useEffect,useState} from "react";
    export default function Home(){const [ready,set]=useState(false);useEffect(()=>set(true),[]);return <main data-ready={ready}><motion.button whileHover={{scale:1.1}}><ArrowRight size={24}/>Next</motion.button></main>}`;
        await write(file, code);
        const { page, launch, frame } = await studio(t, root);
        page.setDefaultTimeout(55000);
        const { rpc } = await connect(page, launch);
        await frame
          .locator("main[data-ready=true] button .lucide-arrow-right")
          .waitFor();
        const view = ok(await rpc({ op: "scan" }));
        const icon = view.rows.find(
          (r) => r.file === file && r.kind === "icon",
        );
        assert.ok(
          view.rows.some(
            (r) => r.file === file && r.kind === "motion" && r.client,
          ),
        );
        const plan = ok(
          await rpc({
            op: "plan",
            version: view.version,
            edit: {
              scope: "site",
              id: icon.id,
              action: "swap",
              value: "Check",
            },
          }),
        );
        const saved = ok(
          await rpc({ op: "commit", token: plan.token, confirm: true }),
        );
        // Undo at first server paint, before hydration. The new guest must still start.
        await frame.locator("button .lucide-check").waitFor();
        ok(await rpc({ op: "undo", token: saved.undo, confirm: true }));
        await frame
          .locator("main[data-ready=true] button .lucide-arrow-right")
          .waitFor();
        assert.equal(await readFile(join(root, file), "utf8"), code);
      },
    );
  }

test("real Studio MessagePort plays selected Motion in isolation and commits a reviewed two-file change", async (t) => {
  const f = await fixture(t);
  const main =
    'import React from "react";import {createRoot} from "react-dom/client";import {motion} from "framer-motion";import "./app.css";window.count=0;function compute(){window.count++;return "cta"}createRoot(document.getElementById("root")).render(<main><motion.button className={compute()} whileHover={{scale:1.1}} transition={{duration:1}} style={{width:200}}>Save</motion.button></main>)';
  const css = ":root{--ink:#222}button{color:var(--ink)}";
  await f.write("main.jsx", main);
  await f.write("app.css", css);
  const { page, launch, frame, live, button, click } = await studio(t, f.root);
  const { rpc } = await connect(page, launch);
  await live.getByRole("button", { name: "Edit", exact: true }).click();
  const selected = frame.getByRole("button", { name: "Save" });
  await selected.click();
  await page.mouse.move(0, 0);
  await button("Play animation").waitFor();
  await page.waitForTimeout(1100);
  await click("Trace values");
  await live.getByText(/motion.button · className = cta/).waitFor();
  assert.equal(await selected.evaluate(() => window.count), 1);
  await click("Play animation");
  await live.getByText(/Isolated preview/).waitFor();
  await click("Pause playback");
  await button("Resume playback").waitFor();
  await click("Next frame");
  await click("Replay");
  await click("Reset playback");
  await button("Play animation").waitFor();
  assert.equal(await selected.evaluate((el) => el.getAnimations().length), 0);
  const source = (path) => readFile(join(f.root, path), "utf8");
  assert.equal(await source("main.jsx"), main);
  const view = ok(await rpc({ op: "scan" }));
  const find = (kind) => view.rows.find((row) => row.kind === kind).id;
  const edits = [
    {
      id: find("motion"),
      action: "channel",
      key: "whileHover",
      path: ["scale"],
      value: 1.2,
      scope: "site",
    },
    { id: find("token"), scope: "token", action: "set", value: "#fff" },
  ];
  const plan = ok(await rpc({ op: "plan", edits, version: view.version }));
  assert.equal(plan.files.length, 2);
  const saved = ok(
    await rpc({ op: "commit", token: plan.token, confirm: true }),
  );
  assert.match(await source("main.jsx"), /scale:1.2/);
  assert.match(await source("app.css"), /#fff/);
  const undone = ok(
    await rpc({ op: "undo", token: saved.undo, confirm: true }),
  );
  assert.equal(await source("main.jsx"), main);
  assert.equal(await source("app.css"), css);
  const redone = ok(
    await rpc({ op: "redo", token: undone.redo, confirm: true }),
  );
  await f.write("app.css", css + "/* editor */");
  assert.equal(
    (await rpc({ op: "undo", token: redone.undo, confirm: true })).ok,
    false,
  );
  assert.match(await source("main.jsx"), /scale:1.2/);
});

test("rapid component history changes keep the mounted Vite module and source in agreement",async t=>{
  const {root,write}=await fixture(t);
  const initial='import React from "react";import {createRoot} from "react-dom/client";import {ArrowRight} from "lucide-react";createRoot(document.getElementById("root")).render(<button><ArrowRight size={24}/></button>)';
  await write("main.jsx",initial);
  const {page,frame,launch}=await studio(t,root);const {rpc}=await connect(page,launch);
  const scan=ok(await rpc({op:"scan"})),icon=scan.rows.find(x=>x.kind==="icon");
  const plan=ok(await rpc({op:"plan",version:scan.version,edit:{id:icon.id,scope:"site",action:"swap",value:"Check"}}));
  let result=ok(await rpc({op:"commit",token:plan.token,confirm:true}));
  const read=()=>readFile(join(root,"main.jsx"),"utf8");
  const changed=await read();assert.match(changed,/<Check size=\{24\}/);
  await frame.locator("button svg.lucide-check").waitFor();
  for(let i=0;i<6;i++){
    result=ok(await rpc({op:"undo",token:result.undo,confirm:true}));assert.equal(await read(),initial);
    await frame.locator("button svg.lucide-arrow-right").waitFor();
    result=ok(await rpc({op:"redo",token:result.redo,confirm:true}));assert.equal(await read(),changed);
    await frame.locator("button svg.lucide-check").waitFor();
  }
});

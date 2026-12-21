import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { createServer, build } from "vite";
import { openPreview } from "./preview.mjs";
import { createMapper } from "../src/engine/mapping/index.ts";
function ok(result) {
  assert.equal(result.ok, true, JSON.stringify(result.error));
  return result.value;
}
function denied(result, code) {
  assert.equal(result.ok, false);
  assert.equal(result.error.code, code);
  assert.ok(result.error.nextAction);
}
const buttons = `import React from "react"
export function Button(props){ return <button id={props.id} onClick={props.click}>{props.label}</button>}
export function Forward(p){return <Button id={p.id} label={p.title}/>}
`;
const main = `import React,{StrictMode,useState} from "react"
import {createRoot} from "react-dom/client"
import {Button as Action} from "./button.jsx"
function App(){
 const [reverse,flip]=useState(false)
 const rows=Array.from({length:20},(_,i)=>i)
 return <><Action id="first" label="Buy" click={()=>flip(!reverse)}/><Action id="second" label="Buy"/>
 {(reverse?rows.reverse():rows).map(n=><Action key={n} id={'row'+n} label="Buy"/>)}</>
}
createRoot(document.getElementById("root")).render(<StrictMode><App/></StrictMode>)`;
async function fixture(t, input = main, defs = buttons, enabled = true) {
  const root = await mkdtemp(resolve(".test-callers-"));
  const files = {
    "index.html":
      '<div id="root"></div><script type="module" src="/main.jsx"></script>',
    "main.jsx": input,
    "button.jsx": defs,
    "lazy.jsx":
      'import {Button} from "./button.jsx";export function Later(){return <Button label="Buy"/>}',
  };
  for (const [name, text] of Object.entries(files))
    await writeFile(join(root, name), text);
  const mapper = ok(
    await createMapper(root, ["main.jsx", "button.jsx", "lazy.jsx"], [], {
      react: enabled,
    }),
  );
  const config = {
    root,
    configFile: false,
    cacheDir: join(root, "cache"),
    plugins: enabled ? [mapper.plugin] : [],
    logLevel: "error",
    server: { host: "127.0.0.1", port: 0, hmr: false },
  };
  const server = await createServer(config);
  t.after(async () => {
    await server.close();
    await mapper.close();
    await rm(root, { recursive: true, force: true });
  });
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  const page = await openPreview(t);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(origin);
  await page.locator("#first").waitFor({ timeout: 8000 });
  const session = enabled ? ok(await mapper.attach(page, origin)) : null;
  async function pick(id) {
    const box = await page.locator("#" + id).boundingBox();
    return ok(await session.select({ x: box.x + 2, y: box.y + 2 })).observation;
  }
  async function trace(id) {
    return session.reactCaller(await pick(id), "text");
  }
  async function snapshot() {
    return page
      .locator("button")
      .evaluateAll((nodes) =>
        nodes.map((n) => [n.id, n.textContent, n.offsetWidth, n.offsetHeight]),
      );
  }
  async function verify() {
    assert.deepEqual(errors, []);
    for (const [name, text] of Object.entries(files))
      assert.equal(await readFile(join(root, name), "utf8"), text);
  }
  return { session, root, page, trace, pick, snapshot, verify, config };
}
test("two equal direct calls, twenty repeated mounts and reorder under Strict Mode", async (t) => {
  const f = await fixture(t);
  const a = ok(await f.trace("first")),
    b = ok(await f.trace("second"));
  assert.equal(a.value.start, main.indexOf('"Buy"') + 1);
  assert.equal(b.value.start, main.indexOf('"Buy"', a.value.end) + 1);
  assert.ok(a.consumers.some((c) => c.file === "lazy.jsx"));
  assert.equal(a.mountedAtCaller, 1);
  assert.equal(b.mountedAtCaller, 1);
  assert.equal(a.mountedAtHost, 22);
  const ids = new Set(),
    sites = new Set();
  for (let i = 0; i < 20; i++) {
    const row = ok(await f.trace("row" + i));
    assert.equal(row.mountedAtCaller, 20);
    assert.equal(row.repeated, true);
    ids.add(row.instance);
    sites.add(row.value.start);
  }
  assert.equal(ids.size, 20);
  assert.equal(sites.size, 1);
  const before = await f.pick("row0");
  await f.page.click("#first");
  denied(await f.session.reactCaller(before, "text"), "STALE_TARGET");
  assert.equal(ok(await f.trace("row0")).value.start, [...sites][0]);
  assert.equal((await f.snapshot())[2][0], "row19");
  await f.verify();
});
test("disposable original-source controls show 1, 20 and 22 changes independently", async (t) => {
  const original = await fixture(t, main, buttons, false);
  const traced = await fixture(t);
  const baseline = await original.snapshot();
  assert.deepEqual(await traced.snapshot(), baseline);
  const rows = baseline.slice(2).map((r) => r[0]);
  for (const [source, definition, expected] of [
    [main.replace('label="Buy"', 'label="New"'), buttons, ["first"]],
    [
      main.replace("id={'row'+n} label=\"Buy\"", "id={'row'+n} label=\"New\""),
      buttons,
      rows,
    ],
    [
      main,
      buttons.replace("{props.label}", "New"),
      ["first", "second", ...rows],
    ],
  ]) {
    const control = await fixture(t, source, definition, false);
    const actual = (await control.snapshot())
      .filter((r) => r[1] === "New")
      .map((r) => r[0]);
    assert.deepEqual(actual, expected);
    console.log("affected", actual);
    await control.verify();
  }
  await traced.page.click("#first");
  await original.page.click("#first");
  assert.deepEqual(await traced.snapshot(), await original.snapshot());
  const bundle = await build({
    ...traced.config,
    build: { write: false, minify: false },
  });
  const code = (bundle.output ?? bundle[0].output)
    .map((o) => o.code ?? o.source)
    .join("");
  assert.doesNotMatch(
    code,
    /data-quil-|virtual:quil-caller|__record[a-f0-9]{32}/,
  );
  await original.verify();
  await traced.verify();
});
const dynamic = `import React,{memo,cloneElement,StrictMode,Suspense} from 'react'
import {createRoot,} from 'react-dom/client'
import {createPortal} from 'react-dom'
import {Button as Action,Forward} from './button.jsx'
const Memo=memo(Action)
const title="OK"
const unsafe="OK"
const allow=unsafe==="OK"
const t=key=>key
const api={total:5}
let mutated="Before"
mutated="After"
function Local(Action){return <Action id="wrong" label="OK"/>}
function Waiting(){throw new Promise(()=>{})}
function App(){
 const props={get label(){return "Buy"}}
 return <>
 <Forward id="first" title="Buy"/>
 <Action id="constant" label={title}/>
 <Action id="branch" label={allow?"Pay":"Save"}/>
 <Action id="unsafe" label={unsafe}/>
 <Action id="translated" label={t("Buy")}/>
 <Action id="api" label={api.total}/>
 <Action id="total" label={api.total*2}/>
 <Action id="mutated" label={mutated}/>
 <Action id="spread" label="Old" {...props}/>
 <Action id="getter" label={props.label}/>
 {cloneElement(<Action id="clone" label="Buy"/>,{label:"Buy"})}
 <Memo id="memo" label="Buy"/>
 {createPortal(<Action id="portal" label="Buy"/>,document.body)}
 <Suspense fallback={<Action id="fallback" label="Wait"/>}><Action id="discard" label="Unknown"/><Waiting/></Suspense>
 </>
}
createRoot(document.querySelector('#root')).render(<StrictMode><App/></StrictMode>)`;
test("prop forwarding, branch protection, display constants and untrusted application logic", async (t) => {
  const f = await fixture(t, dynamic);
  const a = ok(await f.trace("first"));
  assert.deepEqual(
    a.chain.map((c) => c.prop),
    ["label", "title"],
  );
  assert.equal(a.value.file, "main.jsx");
  assert.equal(ok(await f.trace("constant")).kind, "constant");
  const b = ok(await f.trace("branch"));
  assert.equal(b.branch, "consequent");
  assert.equal(b.value.text, "Pay");
  assert.deepEqual(
    b.protected.map((p) => dynamic.slice(p.start, p.end)),
    ["allow", "Save"],
  );
  for (const id of [
    "unsafe",
    "translated",
    "api",
    "total",
    "mutated",
    "spread",
    "getter",
  ])
    denied(await f.trace(id), "DYNAMIC_SOURCE");
  for (const id of ["clone", "memo"])
    denied(await f.trace(id), "AMBIGUOUS_SOURCE");
  assert.equal(ok(await f.trace("portal")).value.text, "Buy");
  assert.equal(ok(await f.trace("fallback")).value.text, "Wait");
  assert.equal(await f.page.locator("#discard").count(), 0);
  const old = await f.pick("first");
  await f.page
    .locator("#first")
    .evaluate((el) => el.removeAttribute("data-quil-call"));
  denied(await f.session.reactCaller(old, "text"), "STALE_TARGET");
  denied(await f.trace("first"), "AMBIGUOUS_SOURCE");
  await f.verify();
});
test("display-only sample never calls application handlers or changes the live DOM", async (t) => {
  const f = await fixture(t, dynamic);
  const picked = await f.pick("translated");
  const requests = [];
  f.page.on("request", (r) => requests.push(r.url()));
  const before = await f.snapshot();
  const sample = ok(await f.session.displaySample(picked, "Preview only"));
  assert.equal(sample.previewOnly, true);
  assert.equal(sample.text, "Preview only");
  assert.equal(sample.closest.file, "button.jsx");
  const reset = ok(await f.session.displaySample(picked, null));
  assert.equal(reset.text, "Buy");
  assert.deepEqual(await f.snapshot(), before);
  assert.deepEqual(requests, []);
  await f.verify();
});
test("a caller under a literal path guard is distinct from shared layout and shadowing", async (t) => {
  const input = main
    .replace(
      '<Action id="first" label="Buy" click={()=>flip(!reverse)}/>',
      '{location.pathname==="/" ? <Action id="first" label="Buy"/> : null}<Shadow Action={Action}/>',
    )
    .replace(
      "function App()",
      'function Shadow({Action}){return <Action id="shadow" label="Buy"/>} function App()',
    );
  const f = await fixture(t, input);
  assert.equal(ok(await f.trace("first")).route, "/");
  assert.equal(ok(await f.trace("second")).route, null);
  denied(await f.trace("shadow"), "AMBIGUOUS_SOURCE");
  const pending = await f.pick("first");
  await f.page.evaluate(() => history.pushState({}, "", "/elsewhere"));
  denied(await f.session.reactCaller(pending, "text"), "STALE_TARGET");
  await f.verify();
});
test("default evaluation, refs, same names and user props stay independent of tracking", async (t) => {
  const defs =
    buttons +
    `export function Defaulted({label="Default"}){return <button id="default">{label}</button>}`;
  const input = main
    .replace("Button as Action", "Button as Action,Defaulted")
    .replace(
      "function App()",
      `function Button(props){return <button id="local">{props.label}</button>}
 function RefButton(props){
 const ref=React.useRef()
 return <button ref={ref} id="ref" onClick={()=>{ref.current.textContent=Object.keys(props).join(',')}}>{props.label}</button>
 }
 function App()`,
    )
    .replace(
      '<Action id="second" label="Buy"/>',
      '<Defaulted/><Button label="Buy"/><RefButton label="Buy"/>',
    );
  const f = await fixture(t, input, defs);
  const plain = await fixture(t, input, defs, false);
  assert.deepEqual(await f.snapshot(), await plain.snapshot());
  assert.equal(
    ok(await f.trace("local")).chain[0].component,
    "main.jsx#Button",
  );
  assert.equal(
    ok(await f.trace("first")).chain[0].component,
    "button.jsx#Button",
  );
  denied(await f.trace("default"), "AMBIGUOUS_SOURCE");
  for (const view of [plain, f]) {
    await view.page.click("#ref");
    assert.equal(await view.page.locator("#ref").textContent(), "label");
    await view.verify();
  }
  const old = await f.pick("first");
  await writeFile(join(f.root, "button.jsx"), defs + "\n// external");
  denied(await f.session.reactCaller(old, "text"), "STALE_REVISION");
});
test("mutated, recursive, overwritten and ambiguous values refuse a caller claim", async (t) => {
  const defs =
    buttons +
    `
 export function Recursive(p){if(p.n)return <Recursive n={p.n-1} label={p.label}/>;return <button id="recursive">{p.label}</button>}
 export function Mixed(p){const route=p.label;return <button id="mixed" title={route}>{p.label}</button>}`;
  const input = main
    .replace("Button as Action", "Button as Action,Recursive,Mixed")
    .replace(
      '<Action id="second" label="Buy"/>',
      '<Recursive n={14} label="Buy"/><Mixed label="Buy"/><Action id="same" label={true?"Buy":"Buy"}/>',
    );
  const f = await fixture(t, input, defs);
  denied(await f.trace("recursive"), "AMBIGUOUS_SOURCE");
  denied(await f.trace("mixed"), "DYNAMIC_SOURCE");
  denied(await f.trace("same"), "AMBIGUOUS_SOURCE");
  const inFlight = await f.pick("first");
  const pending = f.session.reactCaller(inFlight, "text");
  const next = f.session.select({ x: 0, y: 0 });
  denied(await pending, "STALE_TARGET");
  ok(await next);
  await f.verify();
});

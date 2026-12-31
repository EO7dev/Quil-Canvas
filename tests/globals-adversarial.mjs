import test from "node:test";
import assert from "node:assert/strict";
import {readFile,mkdtemp,rm} from "node:fs/promises";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {fixture,studio} from "./live-support.mjs";

async function chooseRoot(page, name="--brand") {
  const panel=page.getByRole("dialog",{name:"Globals"});
  await panel.getByRole("searchbox").fill(name);
  await panel.getByRole("button").filter({hasText:name}).filter({hasText:":root"}).first().click();
  return panel;
}
const css=":root{--brand:#635bff}.ordinary{color:var(--brand)}@media(max-width:500px){.ordinary{color:#008800}}";
const main='import React from "react";import {createRoot} from "react-dom/client";import "./app.css";createRoot(document.getElementById("root")).render(<main><article className="ordinary">Ordinary</article><article className="dark">Dark</article></main>)';

test("a matching live rule from the wrong stylesheet cannot authorize Globals preview",async t=>{
  const f=await fixture(t);
  const disconnected=":root{--brand:#635bff}";
  await f.write("disconnected.css",disconnected);
  await f.write("app.css","article{color:var(--brand)}");
  await f.write("main.jsx",main+';const s=document.createElement("style");s.textContent=":root{--brand:#635bff}";document.head.append(s);');
  const {page,frame,launch,click}=await studio(t,f.root);
  await launch();await click("Edit");await click("Globals");
  const panel=await chooseRoot(page);
  await panel.getByLabel(":root --brand").fill("#a499ff");
  await click("Preview changes");
  await panel.getByText("No unique matching rule on this board.").waitFor();
  assert.equal(await panel.getByRole("button",{name:"Apply globals"}).count(),0);
  assert.equal(await readFile(join(f.root,"disconnected.css"),"utf8"),disconnected);
  assert.equal(await frame.locator("article").first().evaluate(el=>getComputedStyle(el).color),"rgb(99, 91, 255)");
});

test("comparison previews three mounted widths together and restores exact protected override",async t=>{
  const f=await fixture(t);await f.write("app.css",css);await f.write("main.jsx",main);
  const {page,launch,button}=await studio(t,f.root);page.setDefaultTimeout(30000);
  await launch();await button("Artboards").click();
  const dialog=page.getByRole("dialog",{name:"Artboards"});
  const cards=dialog.locator(".board");
  await cards.nth(2).locator(".board-pick").waitFor();
  await cards.first().locator(".board-pick").waitFor();
  await cards.first().locator(".board-pick").click({position:{x:25,y:12}});
  await dialog.getByRole("button",{name:"Globals",exact:true}).click();
  const panel=await chooseRoot(page);
  await panel.getByLabel(":root --brand").fill("#a499ff");
  await panel.getByLabel("Compare up to three live artboards").check();
  await panel.getByRole("button",{name:"Preview changes"}).click();
  await panel.getByText(/Only these artboards were checked/).waitFor();
  const readColours=async()=>Promise.all([1280,768,390].map(width=>dialog.frameLocator(`iframe[title="Artboard / ${width} Default"]`).locator(".ordinary").evaluate(el=>getComputedStyle(el).color)));
  assert.deepEqual(await readColours(),["rgb(164, 153, 255)","rgb(164, 153, 255)","rgb(0, 136, 0)"]);
  assert.equal(await readFile(join(f.root,"app.css"),"utf8"),css);
  await panel.getByRole("button",{name:"Discard preview"}).click();
  await panel.getByRole("button",{name:"Preview changes"}).waitFor();
  assert.deepEqual(await readColours(),["rgb(99, 91, 255)","rgb(99, 91, 255)","rgb(0, 136, 0)"]);
  assert.equal(await readFile(join(f.root,"app.css"),"utf8"),css);
});

test("grouped Globals undo and redo are restored by receipts after connector restart",async t=>{
  const f=await fixture(t),state=await mkdtemp(join(tmpdir(),"quil-globals-restart-"));
  t.after(()=>rm(state,{recursive:true,force:true}));
  const light=":root{--brand:#635bff}.ordinary,.dark{color:var(--brand)}";
  const dark=".dark{--brand:#332211}";
  await f.write("app.css",light);await f.write("dark.css",dark);await f.write("main.jsx",main.replace('import "./app.css";','import "./app.css";import "./dark.css";'));
  const first=await studio(t,f.root,{state});first.page.setDefaultTimeout(25000);
  await first.launch();await first.click("Edit");await first.click("Globals");
  const panel=await chooseRoot(first.page);
  await panel.getByLabel(":root --brand").fill("#a499ff");await panel.getByLabel(".dark --brand").fill("#110000");
  await first.click("Preview changes");await first.click("Apply globals");await panel.getByText(/Saved ·/).waitFor();
  const read=()=>Promise.all(["app.css","dark.css"].map(file=>readFile(join(f.root,file),"utf8")));
  const after=[light.replace("#635bff","#a499ff"),dark.replace("#332211","#110000")];
  assert.deepEqual(await read(),after);
  await first.runtime.stop();await first.page.context().browser().close();
  const next=await studio(t,f.root,{state});next.page.setDefaultTimeout(25000);
  await next.launch();await next.click("Globals");const secondPanel=next.page.getByRole("dialog",{name:"Globals"});
  await secondPanel.getByRole("button",{name:"Undo global"}).click();await secondPanel.getByText(/Undone ·/).waitFor();assert.deepEqual(await read(),[light,dark]);
  await secondPanel.getByRole("button",{name:"Redo global"}).click();await secondPanel.getByText(/Redone ·/).waitFor();assert.deepEqual(await read(),after);
  await f.write("app.css",after[0]+"/* outside */");
  await secondPanel.getByRole("button",{name:"Refresh globals"}).click();
  await secondPanel.getByText(/Source changed since the last global edit/).waitFor();assert.equal(await secondPanel.getByRole("button",{name:"Undo global"}).count(),0);
  assert.deepEqual(await read(),[after[0]+"/* outside */",after[1]]);
});

test("explicit extraction of two equal CSS literals preserves an opted-out third style",async t=>{
  const f=await fixture(t);
  const source=":root{--other:1px}.one{color:#635bff}.two{color:#635bff}.three{color:#635bff}";
  await f.write("app.css",source);await f.write("main.jsx",main.replace('<article className="ordinary">Ordinary</article><article className="dark">Dark</article>','<article className="one">One</article><article className="two">Two</article><article className="three">Three</article>'));
  const {page,frame,launch,click}=await studio(t,f.root);page.setDefaultTimeout(25000);await launch();await click("Edit");await click("Globals");
  const panel=page.getByRole("dialog",{name:"Globals"});await panel.getByLabel("Evidence").selectOption("Repeated");await panel.getByRole("button").filter({hasText:"3 sites"}).click();
  await panel.getByLabel("New shared style name").fill("--shared-text");await panel.getByRole("checkbox",{name:/Link \.one/}).check();await panel.getByRole("checkbox",{name:/Link \.two/}).check();
  await panel.getByRole("button",{name:"Review shared style"}).click();await panel.getByText(/no visible changes in sampled elements/).waitFor();
  const colours=()=>frame.locator("article").evaluateAll(els=>els.map(el=>getComputedStyle(el).color));
  const before=["rgb(99, 91, 255)","rgb(99, 91, 255)","rgb(99, 91, 255)"];
  assert.deepEqual(await colours(),before);assert.equal(await readFile(join(f.root,"app.css"),"utf8"),source);
  await click("Apply globals");await panel.getByText(/Saved ·/).waitFor();assert.deepEqual(await colours(),before);
  assert.equal(await readFile(join(f.root,"app.css"),"utf8"),":root{--other:1px;--shared-text:#635bff;}.one{color:var(--shared-text)}.two{color:var(--shared-text)}.three{color:#635bff}");
  await click("Undo global");await panel.getByText(/Undone ·/).waitFor();assert.equal(await readFile(join(f.root,"app.css"),"utf8"),source);assert.deepEqual(await colours(),before);
});

test("Tailwind v4 compiled shadcn-style OKLCH aliases preview, save and undo through exact source",async t=>{
  const f=await fixture(t);
  const source='@import "tailwindcss";\n:root{--primary:oklch(0.208 0.042 265.755)}\n@theme inline{--color-primary:var(--primary)}\n.protected{color:oklch(0.208 0.042 265.755)}';
  await f.write("app.css",source);await f.write("vite.config.mjs",'import {defineConfig} from "vite";import tailwind from "@tailwindcss/vite";export default defineConfig({plugins:[tailwind()]});');
  await f.write("main.jsx",'import React from "react";import {createRoot} from "react-dom/client";import "./app.css";createRoot(document.getElementById("root")).render(<main><p className="text-primary">Shared</p><p className="protected">Protected</p></main>);');
  const {page,frame,launch,click}=await studio(t,f.root);page.setDefaultTimeout(35000);await launch();
  const colours=()=>frame.locator("main p").evaluateAll(els=>els.map(el=>getComputedStyle(el).color));
  const before=await colours();assert.equal(before[0],before[1]);assert.match(before[0],/oklch\(/);
  await click("Edit");await click("Globals");const panel=await chooseRoot(page,"--primary");await panel.getByLabel(":root --primary").fill("oklch(0.6 0.15 265)");
  await click("Preview changes");await panel.getByText(/nodes changed/).waitFor();const after=await colours();assert.notEqual(after[0],before[0]);assert.equal(after[1],before[1]);assert.equal(await readFile(join(f.root,"app.css"),"utf8"),source);
  await click("Apply globals");await panel.getByText(/Saved ·/).waitFor();assert.equal(await readFile(join(f.root,"app.css"),"utf8"),source.replace("--primary:oklch(0.208 0.042 265.755)","--primary:oklch(0.6 0.15 265)"));assert.deepEqual(await colours(),after);
  await click("Undo global");await panel.getByText(/Undone ·/).waitFor();assert.equal(await readFile(join(f.root,"app.css"),"utf8"),source);assert.deepEqual(await colours(),before);
});

test("Globals previews every tracked element on a larger mounted board, not a truncated selection",async t=>{
  const f=await fixture(t);const source=":root{--brand:#635bff}.ordinary{color:var(--brand)}.protected{color:#008800}";
  await f.write("app.css",source);await f.write("main.jsx",'import React from "react";import {createRoot} from "react-dom/client";import "./app.css";createRoot(document.getElementById("root")).render(<main>{Array.from({length:600},(_,i)=><p key={i} className={i===599?"protected":"ordinary"}>{i}</p>)}</main>);');
  const {page,frame,launch,click}=await studio(t,f.root);page.setDefaultTimeout(35000);await launch();await click("Edit");await click("Globals");const panel=await chooseRoot(page);await panel.getByLabel(":root --brand").fill("#a499ff");await click("Preview changes");await panel.getByText(/nodes changed/).waitFor();
  const colours=()=>frame.locator("main p").evaluateAll(els=>els.map(el=>getComputedStyle(el).color));const result=await colours();assert.equal(result.length,600);assert.ok(result.slice(0,-1).every(v=>v==="rgb(164, 153, 255)"));assert.equal(result.at(-1),"rgb(0, 136, 0)");
  await click("Discard preview");await panel.getByText("Preview changes").waitFor();assert.ok((await colours()).slice(0,-1).every(v=>v==="rgb(99, 91, 255)"));assert.equal(await readFile(join(f.root,"app.css"),"utf8"),source);
});

test("Globals saves once while a real font request is loading, then verifies the saved render without another write",async t=>{
  const f=await fixture(t);await f.write("app.css",css);await f.write("main.jsx",main);
  const {page,frame,launch,click}=await studio(t,f.root);
  page.setDefaultTimeout(25000);
  const font=await readFile("node_modules/@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2");
  let release;
  const held=new Promise(resolve=>{release=resolve});
  t.after(()=>release());
  await page.route("**/quil-delayed-check.woff2",async route=>{await held;await route.fulfill({contentType:"font/woff2",body:font})});
  await launch();await click("Edit");await click("Globals");const panel=await chooseRoot(page);
  await panel.getByLabel(":root --brand").fill("#a499ff");await click("Preview changes");await panel.getByText(/nodes changed/).waitFor();
  await frame.locator("article").first().evaluate(()=>{
    const font=new FontFace("QuilDelayedCheck","url(/quil-delayed-check.woff2)");
    document.fonts.add(font);
    void font.load();
  });
  assert.equal(await frame.locator("article").first().evaluate(()=>document.fonts.status),"loading");
  await click("Apply globals");await panel.getByText("Saved · render unverified",{exact:true}).waitFor();
  const expected=css.replace("#635bff","#a499ff");
  assert.equal(await readFile(join(f.root,"app.css"),"utf8"),expected);
  const {stat}=await import("node:fs/promises");
  const saved=await stat(join(f.root,"app.css"),{bigint:true});
  release();
  await frame.locator("article").first().evaluate(()=>document.fonts.ready);
  await click("Check render");
  await panel.getByText(/resampled styles match reviewed result/).waitFor();
  const checked=await stat(join(f.root,"app.css"),{bigint:true});
  assert.equal(checked.ino,saved.ino);assert.equal(checked.mtimeNs,saved.mtimeNs);
  assert.equal(await readFile(join(f.root,"app.css"),"utf8"),expected);
  await click("Undo global");await panel.getByText(/Undone ·/).waitFor();
  assert.equal(await readFile(join(f.root,"app.css"),"utf8"),css);
});

test("unrelated readable constructed stylesheet does not block exact Globals owner, competing rule does",async t=>{
  const f=await fixture(t);await f.write("app.css",css);await f.write("main.jsx",main);
  const {page,frame,launch,click}=await studio(t,f.root);
  await launch();await click("Edit");await click("Globals");const panel=await chooseRoot(page);
  const article=frame.locator("article").first();
  await article.evaluate(()=>{
    const sheet=new CSSStyleSheet();sheet.replaceSync(".unrelated { color: green }");document.adoptedStyleSheets=[sheet];
  });
  await panel.getByLabel(":root --brand").fill("#a499ff");
  await click("Preview changes");await panel.getByText(/nodes changed/).waitFor();await click("Discard preview");
  await panel.getByRole("button",{name:"Preview changes"}).waitFor();
  await article.evaluate(()=>document.adoptedStyleSheets[0].replaceSync(":root { --brand: #635bff }"));
  await click("Preview changes");await panel.getByText("No unique matching rule on this board.").waitFor();
  assert.equal(await panel.getByRole("button",{name:"Apply globals"}).count(),0);
  assert.equal(await readFile(join(f.root,"app.css"),"utf8"),css);
});

test("exact imported compiler rule works with opaque external styling, but never claims a masked result",async t=>{
  let cssPayload=".unrelated-remote{color:green}";
  // A deterministic distinct-origin response, independent of local loopback
  // browser exceptions or external font service availability.
  const url="https://quil-opaque.example.test/opaque.css";
  const f=await fixture(t),theme=":root {\n  --primary: oklch(0.208 0.042 265.755);\n}\n@theme inline { --color-primary: var(--primary); }\n";
  // Put the stylesheet in the authored fixture HTML so a Vite optimizer
  // restart cannot remove a dynamically injected test prerequisite.
  await f.write("index.html",`<!doctype html><head><link rel="stylesheet" href="${url}?first"></head><div id="root"></div><script type="module" src="/main.jsx"></script>`);
  await f.write("app.css",'@import "tailwindcss";\n@import "./theme.css";\n.protected{color:oklch(0.208 0.042 265.755)}');
  await f.write("theme.css",theme);
  await f.write("vite.config.mjs",'import {defineConfig} from "vite";import tailwind from "@tailwindcss/vite";export default defineConfig({plugins:[tailwind()]});');
  await f.write("main.jsx",'import React from "react";import {createRoot} from "react-dom/client";import "./app.css";createRoot(document.getElementById("root")).render(<main><p className="text-primary">Shared</p><p className="protected">Protected</p></main>);');
  const {page,frame,launch,click}=await studio(t,f.root);page.setDefaultTimeout(35000);
  await page.route("https://quil-opaque.example.test/**",route=>route.fulfill({contentType:"text/css",headers:{"Cache-Control":"no-store"},body:cssPayload}));
  await launch();
  const p=frame.locator("main p").first();
  async function addRemote(suffix){
    await p.evaluate((_element,url)=>new Promise((resolve,reject)=>{const el=document.createElement("link");el.rel="stylesheet";el.href=url;el.onload=()=>resolve();el.onerror=()=>reject(Error("opaque fixture load failed"));document.head.append(el)}),url+suffix);
  }
  assert.equal(await p.evaluate((_element,url)=>{const s=[...document.styleSheets].find(s=>s.href===url+"?first");if(!s)return false;try{void s.cssRules;return false}catch(e){return e.name==="SecurityError"}},url),true);
  await click("Edit");await click("Globals");const panel=await chooseRoot(page,"--primary");
  await panel.getByLabel(":root --primary").fill("oklch(0.6 0.15 265)");
  await click("Preview changes");await panel.getByText(/Some external stylesheets could not be inspected/).waitFor();
  assert.match(await p.evaluate(el=>getComputedStyle(el).color),/0\.6 /);
  assert.equal(await readFile(join(f.root,"theme.css"),"utf8"),theme);
  await click("Discard preview");await panel.getByRole("button",{name:"Preview changes"}).waitFor();
  cssPayload=":root { --primary: oklch(0.208 0.042 265.755) !important; }";
  await addRemote("?override");
  await click("Preview changes");
  await panel.getByText(/No immediate change could be confirmed/).waitFor();
  assert.equal(await panel.getByRole("button",{name:"Apply globals"}).count(),0);
  assert.equal(await readFile(join(f.root,"theme.css"),"utf8"),theme);
});

test("Globals waits for color transitions on both preview and restoration before committing",async t=>{
  const f=await fixture(t);
  const source=":root { --brand: #635bff; } .ordinary { color: var(--brand); transition: color 180ms linear 70ms; }";
  await f.write("app.css",source);await f.write("main.jsx",main);
  const {page,frame,launch,click}=await studio(t,f.root);
  page.setDefaultTimeout(25000);await launch();await click("Edit");await click("Globals");const panel=await chooseRoot(page);
  const colour=()=>frame.locator("article").first().evaluate(el=>getComputedStyle(el).color);
  await panel.getByLabel(":root --brand").fill("#a499ff");await click("Preview changes");await panel.getByText(/nodes changed/).waitFor();
  assert.equal(await colour(),"rgb(164, 153, 255)");
  await click("Discard preview");await panel.getByRole("button",{name:"Preview changes"}).waitFor();assert.equal(await colour(),"rgb(99, 91, 255)");
  await click("Preview changes");await panel.getByText(/nodes changed/).waitFor();
  await click("Apply globals");await panel.getByText(/Saved ·/).waitFor();
  assert.equal(await readFile(join(f.root,"app.css"),"utf8"),source.replace("#635bff","#a499ff"));
  await frame.locator("article").first().evaluate(async el=>{
    const stop=performance.now()+2000;
    while(getComputedStyle(el).color!=="rgb(164, 153, 255)"&&performance.now()<stop)await new Promise(requestAnimationFrame);
  });
  assert.equal(await colour(),"rgb(164, 153, 255)");
});

test("explicit cross-file extraction keeps the selected definition file, protected equal value and exact inverse",async t=>{
  const f=await fixture(t);
  const a=":root{--other:1px}.one{color:#635bff}",b=".two{color:#635bff}.three{color:#635bff}";
  await f.write("app.css",a);await f.write("other.css",b);
  await f.write("main.jsx",main.replace('import "./app.css";','import "./app.css";import "./other.css";').replace('<article className="ordinary">Ordinary</article><article className="dark">Dark</article>','<article className="one">One</article><article className="two">Two</article><article className="three">Three</article>'));
  const {page,frame,launch,click}=await studio(t,f.root);page.setDefaultTimeout(35000);await launch();await click("Edit");await click("Globals");
  const panel=page.getByRole("dialog",{name:"Globals"});await panel.getByLabel("Evidence").selectOption("Repeated");await panel.getByRole("button").filter({hasText:"3 sites"}).click();
  await panel.getByLabel("New shared style name").fill("--shared-text");
  await panel.getByRole("checkbox",{name:/Link \.one/}).check();await panel.getByRole("checkbox",{name:/Link \.two/}).check();
  await panel.getByLabel("Shared style file").selectOption("app.css");
  await panel.getByRole("button",{name:"Review shared style"}).click();await panel.getByText(/no visible changes in sampled elements/).waitFor();
  const read=()=>Promise.all(["app.css","other.css"].map(file=>readFile(join(f.root,file),"utf8")));
  const colours=()=>frame.locator("article").evaluateAll(els=>els.map(el=>getComputedStyle(el).color));
  const before=await colours();assert.deepEqual(await read(),[a,b]);assert.ok(before.every(v=>v==="rgb(99, 91, 255)"));
  await click("Apply globals");await panel.getByText(/Saved ·/).waitFor();assert.deepEqual(await colours(),before);
  assert.deepEqual(await read(),[":root{--other:1px;--shared-text:#635bff;}.one{color:var(--shared-text)}",".two{color:var(--shared-text)}.three{color:#635bff}"]);
  await click("Undo global");await panel.getByText(/Undone ·/).waitFor();assert.deepEqual(await read(),[a,b]);assert.deepEqual(await colours(),before);
});

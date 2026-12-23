import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fixture, studio } from "./live-support.mjs";

const source = 'import React from "react";import {createRoot} from "react-dom/client";import "./app.css";createRoot(document.getElementById("root")).render(<main><article>Card</article><aside>Peer</aside></main>)';
const css = 'body{margin:0}main{display:flex;width:100%;gap:8px}article{box-sizing:border-box;width:30%;min-width:0;flex:none;padding:16px}aside{width:20%;flex:none}@media(max-width:600px){aside{order:-1}}';
async function setup(t) {
  const f = await fixture(t);
  await f.write("main.jsx",source);
  await f.write("app.css",css);
  const app = await studio(t,f.root);
  await app.button("Review dev").waitFor();
  await app.runtime.agent("connect");
  await app.launch();
  await app.live.getByRole("button",{name:"Edit",exact:true}).click();
  return {...f,...app};
}

test("M05 preserves exact geometry and sibling order at 390, 768 and 1440 CSS pixels",{timeout:90000},async t => {
  const app = await setup(t);
  const card = app.frame.locator("article");
  for (const width of [390,768,1440]) {
    await app.page.getByLabel("Viewport width").fill(String(width));
    await card.evaluate(async (_,expected) => {
      while (innerWidth !== expected) await new Promise(resolve => requestAnimationFrame(resolve));
    },width);
    await card.click();
    await app.page.locator(".inspect-outline").waitFor();
    const selection = await app.runtime.agent("get_selection");
    assert.ok(selection?.instance);
    const snapshot = () => card.evaluate(el => ({
      geometry:Array.from(el.parentElement.children,child => {const r=child.getBoundingClientRect();return [r.x,r.y,r.width,r.height];}),
      order:Array.from(el.parentElement.children,child=>[child.tagName,getComputedStyle(child).order]),
      style:el.getAttribute("style"),sheets:document.adoptedStyleSheets.length,
    }));
    const before = await snapshot();
    const context = await app.runtime.agent("get_layout_context",{instance:selection.instance});
    assert.equal(context.viewport.width,width);
    assert.equal(context.parent.width,width);
    assert.ok(Math.abs(context.box.width-width*0.3)<0.1);
    assert.equal(before.order[1][1],width===390?"-1":"0");
    const report = await app.runtime.agent("assess_layout_change",{instance:selection.instance,property:"width",value:Math.round(width*0.3)+16});
    assert.equal(report.assessment.measurement,"simulated");
    assert.equal(report.assessment.moved,width===390?0:1);
    assert.deepEqual(await snapshot(),before);
  }
  assert.equal(await readFile(join(app.root,"main.jsx"),"utf8"),source);
  assert.equal(await readFile(join(app.root,"app.css"),"utf8"),css);
  assert.deepEqual(app.errors,[]);
});

test("M05 directly reports RESET_FAILED when the browser refuses simulation stylesheet removal",{timeout:90000},async t => {
  const app = await setup(t);
  const card = app.frame.locator("article");
  await card.click();
  const {instance} = await app.runtime.agent("get_selection");
  await card.evaluate(() => {
    const descriptor = Object.getOwnPropertyDescriptor(Document.prototype,"adoptedStyleSheets");
    const original = Array.from(document.adoptedStyleSheets);
    let installed = false;
    Object.defineProperty(document,"adoptedStyleSheets",{
      configurable:true,
      get(){return descriptor.get.call(this);},
      set(value){
        if (installed && value.length === original.length) throw Error("Injected stylesheet restoration failure");
        descriptor.set.call(this,value);
        installed = value.length > original.length;
      },
    });
    window.restoreTestStyles = () => {
      delete document.adoptedStyleSheets;
      descriptor.set.call(document,original);
    };
  });
  try {
    await assert.rejects(app.runtime.agent("assess_layout_change",{instance,property:"padding",value:24}),/RESET_FAILED/);
    assert.equal(await readFile(join(app.root,"main.jsx"),"utf8"),source);
    assert.equal(await readFile(join(app.root,"app.css"),"utf8"),css);
  } finally {
    await card.evaluate(() => window.restoreTestStyles());
  }
  assert.equal(await card.evaluate(el=>getComputedStyle(el).padding),"16px");
  assert.equal(await card.evaluate(()=>document.adoptedStyleSheets.length),0);
  assert.deepEqual(app.errors,[]);
});

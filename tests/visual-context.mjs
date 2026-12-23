import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fixture, studio } from "./live-support.mjs";

async function setup(t, jsx, imports = "", css) {
  const { root, write } = await fixture(t);
  const source =
    'import React from "react";import {createRoot} from "react-dom/client";' +
    imports +
    'createRoot(document.getElementById("root")).render(' +
    jsx +
    ")";
  await write("main.jsx", source);
  if (css) await write("card.module.css", css);
  const app = await studio(t, root);
  const { live, frame, launch, button, page } = app;
  await launch();
  await live.getByRole("button", { name: "Edit", exact: true }).click();
  const read = () =>
    readFile(join(root, css ? "card.module.css" : "main.jsx"), "utf8");
  const plan = async (property, value, kind = "base") => {
    await live.getByLabel("Size property").selectOption(property);
    await live.getByLabel("New size in pixels").fill(String(value));
    await live.getByLabel("Rule", { exact: true }).selectOption(kind);
    await button("Choose where to apply").click();
  };
  const apply = async (scope) => {
    const box = live.locator(".visual-size");
    await box.locator('[role="alert"],span').first().waitFor();
    assert.equal(await button(scope).count(), 1, await box.innerText());
    await button(scope).click();
    await button("Undo size change").waitFor();
    const preview = await page.context().browser().newPage();
    await preview.goto(
      new URL(await live.locator("iframe").getAttribute("src")).origin,
    );
    return preview;
  };
  const undo = async () => {
    await button("Undo size change").click();
    await live.getByText("Change undone").waitFor();
    assert.equal(await read(), css ?? source);
  };
  return { ...app, source, read, plan, apply, undo };
}

for (const kind of ["base", "media"])
  test("CSS Module " + kind + " introduction and exact undo", async (t) => {
    const css = ".card {color:red}\n.other {padding: 5px}";
    const { frame, plan, apply, read, undo, live } = await setup(
      t,
      "<main><button className={s.card}>Save</button><button className={s.other}>Cancel</button></main>",
      'import s from "./card.module.css";',
      css,
    );
    if(kind==="media"){
      const width=live.getByLabel("Viewport width");
      await width.fill("768");await width.press("Tab");
      await frame.getByText("Save").evaluate(()=>new Promise((resolve,reject)=>{
        const until=performance.now()+3000;
        function ready(){if(innerWidth===768)resolve(true);else if(performance.now()>until)reject(Error("viewport did not change"));else requestAnimationFrame(ready);}
        ready();
      }));
    }
    await frame.getByText("Save").click();
    await plan("padding", 24, kind);
    const preview = await apply("Across the product");
    if (kind === "base")
      await live.getByText("Saved · Live value matches").waitFor();
    const padding = (loc) =>
      loc.evaluate((n) => getComputedStyle(n).paddingTop);
    const save = preview.getByText("Save");
    assert.equal(await padding(preview.getByText("Cancel")), "5px");
    if(kind==="base")assert.equal(await padding(save),"24px");
    if (kind === "media") {
      await preview.setViewportSize({ width: 769, height: 600 });
      assert.notEqual(await padding(save), "24px");
      await preview.setViewportSize({ width: 768, height: 600 });
    }
    assert.equal(await padding(save), "24px");
    if (kind !== "base") assert.ok((await read()).startsWith(css));
    await preview.close();
    await undo();
  });

test("existing local styles survive optional radius introduction", async (t) => {
  const { frame, plan, apply, undo } = await setup(
    t,
    "<main><Pay/><Pay/></main>",
    'function Pay(){return <button style={{color:"red"}}>Pay</button>}',
  );
  await frame.locator("button").last().click();
  await plan("border-radius", 17);
  const preview = await apply("This instance");
  await preview.getByText("Pay").first().waitFor();
  const values = await preview
    .locator("button")
    .evaluateAll((nodes) =>
      nodes.map((n) => [n.style.color, n.style.borderRadius]),
    );
  assert.deepEqual(values, [
    ["red", ""],
    ["red", "17px"],
  ]);
  await preview.close();
  await undo();
});
test("Lucide width uses only the imported component public prop", async (t) => {
  const { frame, plan, apply, read, undo, live } = await setup(
    t,
    "<main><Star/></main>",
    'import {Star} from "lucide-react";',
  );
  await frame.locator("svg").click({ position: { x: 1, y: 1 } });
  await plan("width", 42);
  const preview = await apply("This instance");
  assert.match(await read(), /<Star width=\{42\}/);
  assert.equal(await preview.locator("svg").getAttribute("width"), "42");
  await preview.close();
  await undo();
});
test("context never falls back to base and partial padding cannot be overwritten", async (t) => {
  const { frame, plan, read, source, live } = await setup(
    t,
    "<main><button style={{paddingLeft:8}}>Pay</button></main>",
  );
  await frame.getByText("Pay").click();
  for (const [prop, kind] of [
    ["height", "hover"],
    ["padding", "base"],
  ]) {
    await plan(prop, 23, kind);
    await live.locator(".visual-size [role=alert]").waitFor();
    assert.equal(await read(), source);
  }
});

test("an imported style prop adds only missing page values and always preserves explicit overrides", async (t) => {
  const { root, write } = await fixture(t);
  const component =
    'import React from "react";export function Pay({style}){return <button style={style}>Pay</button>}';
  const main =
    'import React from "react";import {createRoot} from "react-dom/client";import {Pay} from "./Pay";createRoot(document.getElementById("root")).render(<main><Pay/><Pay style={{color:"red"}}/><Pay style={{padding:7}}/></main>)';
  await write("Pay.jsx", component);
  await write("main.jsx", main);
  const { frame, live, launch, button } = await studio(t, root);
  await launch();
  await live.getByRole("button", { name: "Edit", exact: true }).click();
  const select = async (i) => {
    const previous = await live.locator(".visual-size").elementHandles();
    await frame.locator("button").nth(i).click();
    if (previous.length) await previous[0].waitForElementState("hidden");
    await live.getByLabel("Size property").selectOption("padding");
    await live.getByLabel("New size in pixels").fill("18");
    await button("Choose where to apply").click();
    await button("This instance").waitFor();
  };
  await select(2);
  assert.equal(await button("This page").count(), 0);
  assert.equal(await button("Across the product").count(), 0);
  await live.locator(".visual-size").getByText("Cancel").click();
  await select(0);
  await button("This page").click();
  await button("Undo size change").waitFor();
  const read = (path) => readFile(join(root, path), "utf8");
  assert.equal(await read("Pay.jsx"), component);
  assert.equal(
    await read("main.jsx"),
    main
      .replace("<Pay/>", "<Pay style={{padding: 18}}/>")
      .replace('color:"red"', 'padding: 18, color:"red"'),
  );
  await button("Undo size change").click();
  await live.getByText("Change undone").waitFor();
  assert.equal(await read("main.jsx"), main);
});

test("a public className can style a library component without editing package files", async (t) => {
  const { frame, plan, apply, undo } = await setup(
    t,
    "<main><Star className={s.card}/></main>",
    'import {Star} from "lucide-react";import s from "./card.module.css";',
    ".card {color:red}",
  );
  await frame.locator("svg").click();
  await plan("height", 32);
  const preview = await apply("Across the product");
  assert.equal(
    await preview.locator("svg").evaluate((n) => getComputedStyle(n).height),
    "32px",
  );
  await preview.close();
  await undo();
});

test("M05 refuses clamped width before writing, then accepts a legal value", async (t) => {
  const { frame, plan, apply, undo, live, read, source, button } = await setup(
    t,
    "<main><article style={{maxWidth:80}}>Card</article></main>",
  );
  await frame.getByText("Card").click();
  await plan("width", 140);
  await live.locator(".visual-size [role=alert]").getByText(/constrained/i).waitFor();
  assert.equal(await read(),source);
  assert.equal(await button("This instance").count(),0);
  assert.equal(await frame.locator("article").evaluate(el=>el.offsetWidth),80);
  await plan("width",60);
  const preview=await apply("This instance");
  assert.equal(await preview.locator("article").evaluate(el=>el.offsetWidth),60);
  await preview.close();await undo();
});
test("inactive CSS Module rule cannot authorize a base write",async t=>{
  const css=".card {color:red}";
  const {frame,plan,live,read,button}=await setup(t,
    "<main><article className={s.card}>Card</article></main>",
    'import s from "./card.module.css";',css);
  await frame.getByText("Card").click();
  await plan("padding",24,"media");
  await live.locator(".visual-size [role=alert]").getByText(/activate/i).waitFor();
  assert.equal(await read(),css);
  assert.equal(await button("Across the product").count(),0);
});

test("a live hover condition may be edited with keyboard while pointer remains on the target; inactive hover cannot save",{timeout:90000},async t=>{
  const css=".card {color:red;width:160px;min-height:48px}";
  const {frame,live,read,button,page}=await setup(t,
    "<main><article className={s.card}>Card</article></main>",
    'import s from "./card.module.css";',css);
  const card=frame.getByText("Card");
  await card.click();
  await live.getByLabel("Size property").selectOption("padding");
  await live.getByLabel("New size in pixels").fill("24");
  await live.getByLabel("Rule",{exact:true}).selectOption("hover");
  await button("Choose where to apply").click();
  await live.locator(".visual-size [role=alert]").waitFor();
  assert.equal(await read(),css);
  // Keyboard activation does not move the pointer from the preview. Use the
  // real browser state, not a fabricated :hover rule or forced CSS match.
  // Move through real screen coordinates inside the visible part of the
  // iframe. Wait for Chromium's asynchronous hover style update, not an
  // arbitrary sleep or a forced pseudo-state.
  await card.hover({position:{x:12,y:12}});
  await card.evaluate(el=>new Promise((resolve,reject)=>{
    const deadline=performance.now()+2000;
    const sample=()=>el.matches(":hover")?resolve(true):
      performance.now()>deadline?reject(Error("Actual browser hover did not activate")):requestAnimationFrame(sample);
    sample();
  }));
  assert.equal(await card.evaluate(el=>el.matches(":hover")),true);
  await button("Choose where to apply").press("Enter");
  await button("Across the product").waitFor();
  await button("Across the product").press("Enter");
  await button("Undo size change").waitFor();
  assert.match(await read(),/\.card:hover \{ padding: 24px; \}/);
  const fresh=await page.context().browser().newPage();
  try{
    await fresh.goto(new URL(await live.locator("iframe").getAttribute("src")).origin);
    const el=fresh.locator("article");await el.waitFor();
    assert.notEqual(await el.evaluate(n=>getComputedStyle(n).paddingTop),"24px");
    await el.hover();assert.equal(await el.evaluate(n=>getComputedStyle(n).paddingTop),"24px");
  }finally{await fresh.close();}
  await button("Undo size change").click();await live.getByText("Change undone").waitFor();
  assert.equal(await read(),css);
});


test("pinned CSS hover state persists while using the inspector and saves only the authored rule",{timeout:90000},async t=>{
  const css=".card {width:160px;min-height:48px;padding:4px;color:red} .card:hover {padding:12px;color:blue}";
  const {frame,live,read,button,page}=await setup(t,
    "<main><article className={s.card}>First</article><article className={s.card}>Second</article></main>",
    'import s from "./card.module.css";',css);
  const first=frame.getByText("First",{exact:true}),second=frame.getByText("Second",{exact:true});
  const padding=el=>el.evaluate(n=>getComputedStyle(n).paddingTop);
  await first.click();
  await live.getByLabel("Size property").selectOption("padding");
  await live.getByLabel("Rule",{exact:true}).selectOption("hover");
  await button("Preview hover state").click();
  await live.getByText("CSS preview · hover",{exact:true}).waitFor();
  assert.equal(await padding(first),"12px");
  assert.equal(await padding(second),"4px");
  assert.equal(await first.evaluate(n=>n.matches(":hover")),false);
  assert.equal(await read(),css);
  await live.getByLabel("New size in pixels").fill("24");
  await button("Choose where to apply").click();
  await button("Across the product").waitFor();
  // Clearing the pinned state revokes the scope ticket; it does not
  // materialize hover into a base rule.
  await button("Clear state preview").click();
  await live.getByText("CSS preview · hover",{exact:true}).waitFor({state:"hidden"});
  assert.equal(await padding(first),"4px");
  assert.equal(await button("Across the product").count(),0);
  assert.equal(await read(),css);
  await button("Preview hover state").click();
  await live.getByText("CSS preview · hover",{exact:true}).waitFor();
  await button("Choose where to apply").click();
  await button("Across the product").click();
  await button("Undo size change").waitFor();
  assert.equal(await read(),css.replace("padding:12px","padding:24px"));
  const fresh=await page.context().browser().newPage();
  try{
    await fresh.goto(new URL(await live.locator("iframe").getAttribute("src")).origin);
    const el=fresh.getByText("First",{exact:true});
    await el.waitFor();
    assert.equal(await padding(el),"4px");
    assert.equal(await fresh.locator("[data-quil-interaction-preview]").count(),0);
    await el.hover();
    assert.equal(await padding(el),"24px");
  }finally{await fresh.close();}
  await button("Undo size change").click();
  await live.getByText("Change undone").waitFor();
  assert.equal(await read(),css);
});

test("pinned state clears on reselection and unsupported compound state refuses without changing CSS",{timeout:90000},async t=>{
  const css=".card {width:160px;padding:4px} .card:hover {padding:12px}";
  const {frame,live,read,button}=await setup(t,
    "<main><article className={s.card}>First</article><article className={s.card}>Second</article></main>",
    'import s from "./card.module.css";',css);
  const first=frame.getByText("First",{exact:true}),second=frame.getByText("Second",{exact:true});
  await first.click();
  await live.getByLabel("Rule",{exact:true}).selectOption("hover");
  await button("Preview hover state").click();
  await live.getByText("CSS preview · hover",{exact:true}).waitFor();
  await second.click();
  await live.getByText("CSS preview · hover",{exact:true}).waitFor({state:"hidden"});
  assert.equal(await frame.locator("[data-quil-interaction-preview]").count(),0);
  assert.equal(await read(),css);
  await second.evaluate(node=>{
    const style=document.createElement("style");
    style.textContent="article:hover > span { color: red }";
    document.head.append(style);
  });
  await live.getByLabel("Rule",{exact:true}).selectOption("hover");
  await button("Preview hover state").click();
  await live.locator(".visual-size [role=alert]").getByText(/cannot be previewed safely/i).waitFor();
  assert.equal(await frame.locator("[data-quil-interaction-preview]").count(),0);
  assert.equal(await read(),css);
});

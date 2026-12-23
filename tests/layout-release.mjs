import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fixture, studio } from "./live-support.mjs";

const pre='import React from "react";import {createRoot} from "react-dom/client";';
function project(jsx,imports=""){
  return pre+imports+'createRoot(document.getElementById("root")).render('+jsx+');';
}
async function select(app,selector="article"){
  await app.live.getByRole("button",{name:"Edit",exact:true}).click();
  await app.frame.locator(selector).click();
}
async function plan(app,mode,value){
  await app.live.getByLabel("Sizing mode").selectOption(mode);
  if(value!==undefined)await app.live.getByLabel(mode==="relative"?"New size in percent":"New size in pixels").fill(String(value));
  await app.button("Choose where to apply").click();
}
async function verify(app,scope,file,expected,original,cssValue){
  await app.button(scope).waitFor();
  await app.button(scope).click();
  await app.button("Undo size change").waitFor();
  assert.equal(await readFile(file,"utf8"),expected);
  const browser=app.page.context().browser(), fresh=await browser.newPage();
  try{
    const src=await app.live.locator("iframe").getAttribute("src");
    await fresh.goto(new URL(src).origin);
    const card=fresh.locator("article");
    await card.waitFor();
    const typed=()=>card.evaluate(el=>el.computedStyleMap().get("width").toString());
    await fresh.waitForFunction(expected=>document.querySelector("article")?.computedStyleMap().get("width").toString()===expected,cssValue);
    assert.equal(await typed(),cssValue);
    if(cssValue==="50%"){
      assert.equal(await card.evaluate(el=>el.offsetWidth),200);
      await fresh.setViewportSize({width:320,height:600});
      // The container is 400px in a wide viewport, 100% otherwise.
      assert.ok(await card.evaluate(el=>el.offsetWidth)<200);
      assert.equal(await typed(),"50%");
    }
  }finally{await fresh.close();}
  await app.button("Undo size change").click();
  await app.live.getByText("Change undone").waitFor();
  assert.equal(await readFile(file,"utf8"),original);
}
const parent='<main style={{width:"100%",maxWidth:400}}>';
for(const [mode,value,cssValue] of [["relative",50,"50%"],["fill",undefined,"100%"],["hug",undefined,"fit-content"],["auto",undefined,"auto"]]){
  test("Vite inline literal "+mode+" saves CSS intent, reloads and undoes exact bytes",{timeout:90000},async t=>{
    const f=await fixture(t);
    const source=project(parent+'<article style={{width:"30%",color:"red"}}>Card</article></main>');
    await f.write("main.jsx",source);
    const app=await studio(t,f.root);
    await app.launch();await select(app);
    await plan(app,mode,value);
    await verify(app,"This instance",join(f.root,"main.jsx"),source.replace('"30%"',JSON.stringify(cssValue)),source,cssValue);
    assert.deepEqual(app.errors,[]);
  });
}
for(const item of [
  {name:"CSS Module",imports:'import s from "./card.module.css";',jsx:'<article className={s.card}>Card</article>',file:"card.module.css",css:".card {width:120px;color:red}",scope:"Across the product",expected:"50%"},
  {name:"Tailwind",imports:'import "./app.css";',jsx:'<article className="w-[60px] md:w-[120px]">Card</article>',file:"app.css",css:'@import "tailwindcss/utilities.css" layer(utilities) source(none); @source "./main.jsx"; @theme {--breakpoint-md:768px;}',scope:"This instance",expected:"50%"},
  {name:"Emotion",imports:'import styled from "@emotion/styled";const Card=styled.article({width:"120px"});',jsx:"<Card>Card</Card>",scope:"Across the product",expected:"50%"},
  {name:"styled-components",imports:'import styled from "styled-components";const Card=styled.article`width:120px;`;',jsx:"<Card>Card</Card>",scope:"Across the product",expected:"50%"},
]){
  test("Vite "+item.name+" preserves explicit responsive source through save/reload/undo",{timeout:90000},async t=>{
    const f=await fixture(t);
    const source=project(parent+item.jsx+"</main>",item.imports);
    await f.write("main.jsx",source);
    if(item.file)await f.write(item.file,item.css);
    if(item.name==="Tailwind")await f.write("vite.config.mjs",'import tw from "@tailwindcss/vite";export default {plugins:[tw()]}');
    const app=await studio(t,f.root);
    await app.launch();await select(app);await plan(app,"relative",50);
    const cssModule=item.name==="CSS Module";
    const file=join(f.root,cssModule?item.file:"main.jsx");
    const original=cssModule?item.css:source;
    // The responsive Tailwind variant retains its prefix and its base width.
    const expected=original.replace("120px","50%");
    if(item.name==="Tailwind"){
      await app.button(item.scope).click();
      await app.button("Undo size change").waitFor();
      assert.equal(await readFile(file,"utf8"),expected);
      const fresh=await app.page.context().browser().newPage();
      try{
        await fresh.goto(new URL(await app.live.locator("iframe").getAttribute("src")).origin);
        await fresh.waitForFunction(()=>document.querySelector("article")?.computedStyleMap().get("width").toString()==="50%");
        await fresh.setViewportSize({width:767,height:600});
        assert.equal(await fresh.locator("article").evaluate(el=>el.offsetWidth),60);
        await fresh.setViewportSize({width:768,height:600});
        assert.equal(await fresh.locator("article").evaluate(el=>el.offsetWidth),200);
      }finally{await fresh.close();}
      await app.button("Undo size change").click();
      await app.live.getByText("Change undone").waitFor();
      assert.equal(await readFile(file,"utf8"),original);
    }else await verify(app,item.scope,file,expected,original,item.expected);
    assert.deepEqual(app.errors,[]);
  });
}
test("numeric-only component props, tokens and implicit pixel conversions remain protected",{timeout:90000},async t=>{
  const f=await fixture(t);
  const source=project(parent+'<article style={{width:"50%"}}>Relative</article><article style={{width:"var(--size)"}}>Token</article></main>');
  await f.write("main.jsx",source);
  const app=await studio(t,f.root);await app.launch();
  await app.live.getByRole("button",{name:"Edit",exact:true}).click();
  await app.frame.getByText("Relative").click();
  await plan(app,"existing",120);
  await app.live.locator(".visual-size [role=alert]").waitFor();
  assert.equal(await readFile(join(f.root,"main.jsx"),"utf8"),source);
  const previous=await app.live.locator(".visual-size").elementHandle();
  await app.frame.getByText("Token").click();
  // Selection crosses the frame asynchronously and remounts the inspector.
  // Never fill controls belonging to the previous selected element.
  await previous.waitForElementState("hidden");
  await plan(app,"relative",50);
  await app.live.locator(".visual-size [role=alert]").waitFor();
  assert.equal(await readFile(join(f.root,"main.jsx"),"utf8"),source);
});

async function rpcPlan(app){
  const response=app.page.waitForResponse(r=>r.url().endsWith("/rpc")&&
    r.request().method()==="POST"&&r.request().postDataJSON()?.[0]==="visual");
  await app.live.getByLabel("New size in pixels").fill("120");
  await app.button("Choose where to apply").click();
  const res=await response, result=await res.json();
  assert.equal(result.ok,true,JSON.stringify(result));
  const [tool,session,raw]=res.request().postDataJSON();
  const authorization=res.request().headers().authorization;
  const payload=JSON.parse(raw);
  return async()=>app.page.evaluate(async({tuple,authorization})=>{
    const response=await fetch("/rpc",{method:"POST",headers:{
      "Content-Type":"application/json","X-Quil-Version":"0.11",Authorization:authorization},body:JSON.stringify(tuple)});
    return response.json();
  },{tuple:[tool,session,JSON.stringify({...payload,commit:{ticket:result.value.ticket,scope:"instance"}})],authorization});
}
for(const change of ["breakpoint","application state","recycled mount","layout dependency"]){
  test("old M05 authorization refuses "+change+" without changing source",{timeout:90000},async t=>{
    const f=await fixture(t);
    const source=project(parent+'<article style={{width:100}} data-quil-state="ready">Card</article></main>','import "./app.css";');
    const css="article{color:red}";
    await f.write("main.jsx",source);await f.write("app.css",css);
    const app=await studio(t,f.root);await app.launch();await select(app);
    const replay=await rpcPlan(app);
    const card=app.frame.locator("article");
    if(change==="breakpoint"){
      const viewport=app.live.getByLabel("Viewport width");
      await viewport.fill("640");await viewport.press("Tab");
      await card.evaluate(()=>new Promise((resolve,reject)=>{
        const end=performance.now()+3000;
        const check=()=>innerWidth===640?resolve(true):performance.now()>end?reject(Error("viewport did not change")):requestAnimationFrame(check);
        check();
      }));
    }else if(change==="application state"){
      await card.evaluate(el=>{el.dataset.quilState="loading";});
    }else if(change==="recycled mount"){
      await card.evaluate(el=>el.replaceWith(el.cloneNode(true)));
    }else{
      await f.write("app.css",css+"\nmain {max-width:180px}");
    }
    const result=await replay();
    assert.equal(result.ok,false,JSON.stringify(result));
    assert.ok(["STALE_TARGET","STALE_REVISION","UNVERIFIED","UNSAFE_LAYOUT","BRIDGE_UNAVAILABLE"].includes(result.error.code),JSON.stringify(result));
    assert.equal(await readFile(join(f.root,"main.jsx"),"utf8"),source);
    if(change==="layout dependency")assert.equal(await readFile(join(f.root,"app.css"),"utf8"),css+"\nmain {max-width:180px}");
  });
}

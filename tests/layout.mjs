import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { appearanceDefinitions } from "../src/engine/commands/appearance.mjs";
import { fixture, studio } from "./live-support.mjs";
import { inspectionChannel } from "../runtime/inspection-channel.mjs";

const code=await readFile(new URL("../runtime/layout-guest.js",import.meta.url),"utf8");
const pure=runInNewContext("const appearance=("+appearanceDefinitions.toString()+")();\n"+code+"\n;({layoutPx,layoutConstraint,layoutIntent,gridAlignment})");
test("pixel constraints distinguish box models and refuse unknown or conflicting bounds",()=>{
  const base={current:"302px",min:"0px",max:"360px",chrome:20,boxSizing:"border-box",aspectRatio:"auto",autoMinKnown:true};
  assert.equal(pure.layoutConstraint("width",base).min,20);
  assert.equal(pure.layoutConstraint("width",{...base,boxSizing:"content-box"}).min,0);
  for(const patch of [{max:"50%"},{min:"auto",autoMinKnown:false},{aspectRatio:"1 / 1"},{max:"10px"},{chrome:null}]){
    const r=pure.layoutConstraint("width",{...base,...patch});
    assert.equal(r.min,null);assert.equal(r.max,null);assert.ok(r.issues.includes("incomplete"));
  }
  for(const s of ["Infinitypx","-2px","50%","auto","1e9px",null]) assert.equal(pure.layoutPx(s),null);
  assert.equal(pure.layoutConstraint("padding",{current:"12px 8px"}).measured,null);
});

test("sizing intent never silently converts units and grid alignment requires spare room",()=>{
  for(const [strategy,value,css] of [["fixed",120,"120px"],["relative",50,"50%"],["fill",undefined,"100%"],["hug",undefined,"fit-content"],["auto",undefined,"auto"]]){
    assert.equal(pure.layoutIntent("assess_layout_change",{property:"width",strategy,value}).css,css);
  }
  for(const q of [{property:"width",strategy:"relative",value:101},{property:"padding",strategy:"hug"},{property:"height",strategy:"auto",value:10},{property:"width",value:NaN},{property:"width",strategy:"fixed"}])
    assert.equal(pure.layoutIntent("assess_layout_change",q),null);
  assert.equal(pure.layoutIntent("verify_layout",{property:"width",strategy:"relative",value:50}),null);
  assert.equal(JSON.stringify(pure.gridAlignment({width:360},302,0,0).options.map(x=>x.offset)),JSON.stringify([0,29,58]));
  assert.equal(pure.gridAlignment({width:302},302,0,0),null);
  assert.equal(pure.gridAlignment({width:360},302,12,0),null);
});

test("layout probes simulate and restore actual rendered geometry without source or style writes",async t=>{
  const f=await fixture(t);
  await f.write("main.jsx",'import React from "react";import {createRoot} from "react-dom/client";import "./app.css";createRoot(document.getElementById("root")).render(<main><article style={{width:100}}>Card</article><aside>Peer</aside></main>)');
  await f.write("app.css","main{display:flex;width:360px;gap:10px}article{box-sizing:border-box;min-width:0;max-width:160px;flex:none;padding:4px}aside{width:80px;flex:none}");
  const { runtime, frame, live, launch, errors, button }=await studio(t,f.root);
  // The review button is rendered only after the project selection RPC settles.
  await button("Review dev").waitFor();
  await runtime.agent("connect");
  await launch();
  await live.getByRole("button",{name:"Edit",exact:true}).click();
  const card=frame.locator("article");
  await card.click();
  const {instance}=await runtime.agent("get_selection");
  const snapshot=()=>card.evaluate(el=>({style:el.getAttribute("style"),width:el.offsetWidth,peer:el.nextElementSibling.getBoundingClientRect().x,sheets:document.adoptedStyleSheets.length}));
  const before=await snapshot(),source=await readFile(f.root+"/main.jsx","utf8");
  const context=await runtime.agent("get_layout_context",{instance});
  assert.equal(context.parentLayout,"flex");
  assert.equal(context.sourceEditable,false);
  assert.equal(context.constraints.length,4);
  const bounds=await runtime.agent("get_layout_constraints",{instance,property:"width"});
  assert.equal(bounds.constraints[0].basis,"bounded");
  assert.equal(bounds.constraints[0].min,8);
  assert.equal(bounds.constraints[0].max,160);
  const result=await runtime.agent("assess_layout_change",{instance,property:"width",value:130});
  assert.equal(result.assessment.measurement,"simulated");
  assert.equal(result.assessment.measured,130);
  assert.equal(result.assessment.moved,1);
  assert.ok(result.assessment.issues.includes("siblings-moved"));
  assert.deepEqual(await snapshot(),before);
  assert.equal(await readFile(f.root+"/main.jsx","utf8"),source);
  const clamped=await runtime.agent("get_layout_impact",{instance,property:"width",value:200});
  assert.ok(clamped.assessment.issues.includes("clamped"));
  assert.equal(clamped.assessment.measured,160);
  for(const [strategy,value] of [["relative",30],["fill",undefined],["hug",undefined],["auto",undefined]]){
    const sized=await runtime.agent("assess_layout_change",{instance,property:"width",strategy,...(value===undefined?{}:{value})});
    assert.equal(sized.proposal.strategy,strategy);
    assert.equal(sized.assessment.measurement,"simulated");
    assert.deepEqual(await snapshot(),before);
  }
  // An automatic flex minimum depends on content; never invent a finite
  // bound for it. Still prove the independently authored max through the
  // actual browser candidate and restore the original layout.
  await card.evaluate(el=>{el.style.minWidth="auto";});
  const dynamicBefore=await snapshot();
  const dynamic=await runtime.agent("get_layout_constraints",{instance,property:"width"});
  assert.equal(dynamic.constraints[0].basis,"dynamic");
  assert.equal(dynamic.constraints[0].min,null);
  assert.equal(dynamic.constraints[0].max,null);
  const dynamicClamp=await runtime.agent("assess_layout_change",{instance,property:"width",value:200});
  assert.equal(dynamicClamp.assessment.measurement,"simulated");
  assert.equal(dynamicClamp.assessment.measured,160);
  assert.ok(dynamicClamp.assessment.issues.includes("clamped"));
  assert.deepEqual(await snapshot(),dynamicBefore);
  await card.evaluate(el=>el.style.removeProperty("min-width"));
  assert.deepEqual(await snapshot(),before);
  const observed=await runtime.agent("verify_layout",{instance,property:"width",value:130});
  assert.equal(observed.assessment.measurement,"observed");
  assert.equal(observed.assessment.measured,100);
  assert.ok(observed.assessment.issues.includes("clamped"));
  for(const args of [{instance,property:"left",value:2},{instance,property:"width",value:NaN},{instance,property:"width",value:-1},{instance,property:"width",value:4,selector:"*"}])
    await assert.rejects(runtime.agent("assess_layout_change",args),/INVALID_INPUT/);
  await card.evaluate(el=>{el.style.transition="width 1s";});
  const motionBefore=await snapshot();
  const motion=await runtime.agent("assess_layout_change",{instance,property:"width",value:120});
  assert.equal(motion.assessment.measurement,"none");
  assert.ok(motion.assessment.issues.includes("unverified"));
  assert.deepEqual(await snapshot(),motionBefore);
  await card.evaluate(el=>el.replaceWith(el.cloneNode(true)));
  await assert.rejects(runtime.agent("assess_layout_change",{instance,property:"width",value:120}),/STALE_TARGET/);
  assert.deepEqual(errors,[]);
});

test("layout channel rejects unexpected fields and cross-request substitution",async()=>{
  const channel=inspectionChannel();
  const instance=crypto.randomUUID();
  const pending=channel.ask("s","get_layout_context",instance,undefined,undefined,{});
  const rejected=assert.rejects(pending,/BRIDGE_UNAVAILABLE/);
  const q=await channel.exchange("s","poll");
  await channel.exchange("s",JSON.stringify({request:q.request,value:{instance,sourceEditable:true}}));
  await rejected;
});

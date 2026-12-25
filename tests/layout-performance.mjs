import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {dirname} from "node:path";
import {cpus,platform,arch} from "node:os";
import {fixture,studio} from "./live-support.mjs";
import {appearanceDefinitions} from "../src/engine/commands/appearance.mjs";
const p95=values=>[...values].sort((a,b)=>a-b)[Math.ceil(values.length*0.95)-1];
test("M05 actual browser and full host assessment benchmark on 10,000 elements",{timeout:180000},async t=>{
  const f=await fixture(t);
  await f.write("main.jsx",`import React from "react";import {createRoot} from "react-dom/client";import "./app.css";
createRoot(document.getElementById("root")).render(<main><section><article style={{width:100}}>Card</article><aside>Peer</aside></section><div aria-label="Large content">{Array.from({length:10000},(_,i)=><span key={i}>{i}</span>)}</div></main>)`);
  await f.write("app.css","section{display:flex;width:400px;gap:8px}article,aside{flex:none}aside{width:80px}span{display:inline-block;width:40px;height:20px}");
  const app=await studio(t,f.root);
  await app.button("Review dev").waitFor();
  await app.runtime.agent("connect");await app.launch();
  await app.live.getByRole("button",{name:"Edit",exact:true}).click();
  await app.frame.locator("article").click();
  const {instance}=await app.runtime.agent("get_selection");
  const samples={context:[],assessment:[]};
  for(let i=0;i<35;i++){
    let start=performance.now();
    const context=await app.runtime.agent("get_layout_context",{instance});
    if(i>=5)samples.context.push(performance.now()-start);
    assert.equal(context.parentLayout,"flex");
    start=performance.now();
    const report=await app.runtime.agent("assess_layout_change",{instance,property:"width",value:120});
    if(i>=5)samples.assessment.push(performance.now()-start);
    assert.equal(report.assessment.measurement,"simulated");
    assert.equal(report.assessment.measured,120);
    assert.equal(report.assessment.moved,1);
  }
  const code=(await Promise.all(["geometry","layout-guest"].map(name=>readFile("runtime/"+name+".js","utf8")))).join("\n");
  const browser=app.page.context().browser(), bench=await browser.newPage();
  let local;
  try{
    await bench.route("http://127.0.0.1:4321/",r=>r.fulfill({contentType:"text/html",body:"<main><section style='display:flex;width:400px'><article style='width:100px;flex:none'>Card</article><aside>Peer</aside></section><div id='large'></div></main>"}));
    await bench.goto("http://127.0.0.1:4321/");
    await bench.addScriptTag({content:"const appearance=("+appearanceDefinitions.toString()+")();\n"+code});
    local=await bench.evaluate(()=>{
      document.querySelector("#large").innerHTML="<span>row</span>".repeat(10000);
      const el=document.querySelector("article"),parent=el.parentElement,ids=new WeakMap();
      let index=0;
      const identify=node=>{if(!ids.has(node))ids.set(node,++index);return ids.get(node);};
      const view=()=>({...measureLayout(el,getComputedStyle(el),parent,getComputedStyle(parent),[]),
        target:{instance:"bench"},identity:"mounted",context:{viewport:{width:innerWidth,height:innerHeight},routeInstance:"bench",layout:1,state:1}});
      const results={context:[],fingerprint:[],simulation:[]};
      for(let i=0;i<105;i++){
        let start=performance.now();
        const c=layoutProbe(el,view(),"get_layout_context",{},()=>true);
        if(i>=5)results.context.push(performance.now()-start);
        if(!c.value)throw Error("context unavailable");
        start=performance.now();
        if(!layoutFingerprint(el,identify))throw Error("fingerprint unavailable");
        if(i>=5)results.fingerprint.push(performance.now()-start);
        start=performance.now();
        const report=layoutProbe(el,view(),"assess_layout_change",{property:"width",value:120},()=>true);
        if(i>=5)results.simulation.push(performance.now()-start);
        if(report.value?.assessment.measurement!=="simulated"||report.value.assessment.measured!==120||el.offsetWidth!==100)throw Error("failed simulation/restoration");
      }
      return results;
    });
  }finally{await bench.close();}
  const measured={localContext:p95(local.context),localFingerprint:p95(local.fingerprint),localImpact:p95(local.simulation),
    hostContext:p95(samples.context),hostAssessment:p95(samples.assessment)};
  const targets={localContext:5,localFingerprint:8,localImpact:50,hostContext:50,hostAssessment:150};
  const report={profile:{os:platform(),arch:arch(),cpu:cpus()[0]?.model,node:process.version,chromium:browser.version(),elements:10000,warmups:5,localSamples:100,hostSamples:30},
    metric:"p95 milliseconds; uncached reads; MCP round trip measured separately from local simulation",measured,targets,
    met:Object.fromEntries(Object.keys(targets).map(k=>[k,measured[k]<=targets[k]]))};
  console.log("M05_BENCHMARK "+JSON.stringify(report));
  if(process.env.QUIL_BENCHMARK_PATH){
    await mkdir(dirname(process.env.QUIL_BENCHMARK_PATH),{recursive:true});
    await writeFile(process.env.QUIL_BENCHMARK_PATH,JSON.stringify(report,null,2)+"\n");
  }
  assert.equal(await app.frame.locator("article").evaluate(el=>el.offsetWidth),100);
  assert.deepEqual(app.errors,[]);
  if(process.env.QUIL_STRICT_LAYOUT_PERF==="1")
    assert.ok(Object.values(report.met).every(Boolean),JSON.stringify(report));
});

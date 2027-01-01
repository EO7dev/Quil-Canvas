// Real native Pages and App Router browser checks. These deliberately hold a genuine
// FontFace request after the exact new revision is mounted and its authenticated
// live bridge is ready; no mocked render values or verification replies.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, symlink } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fixture, studio } from "./live-support.mjs";
import { nativeNext } from "./next-native-support.mjs";
import { createHash } from "node:crypto";

const original='import React from "react";export default function Home(){return <main style={{display:"grid",width:320,gridTemplateColumns:"180px 140px",gridTemplateRows:"120px"}}><article id="target" style={{boxSizing:"border-box",width:120,height:76,fontFamily:"sans-serif",fontSize:16,fontWeight:"400",fontStyle:"normal",lineHeight:"24px",letterSpacing:"0px",textAlign:"left",justifySelf:"start",alignSelf:"start",color:"#112233",backgroundColor:"#8899aa",borderColor:"#334455",borderWidth:2,borderStyle:"solid",opacity:"0.8",padding:8,borderRadius:6}}>Ready &amp; chosen</article><aside id="peer" style={{width:80,height:50,color:"#445566",fontSize:14}}>Peer unchanged</aside></main>}';
const background={
 router:"pages", width:390, property:"background-color", label:"background color", initial:"#8899aa", next:"#ccddee",
 initialCss:"rgb(136, 153, 170)", nextCss:"rgb(204, 221, 238)", scope:"This instance", scopes:["instance"],
 files:{"pages/index.jsx":original}, changed:"pages/index.jsx", before:'backgroundColor:"#8899aa"', after:'backgroundColor:"#ccddee"',
};
const peer='<aside id="peer" style={{width:80,height:50,color:"#445566",fontSize:14}}>Peer unchanged</aside>';
const child='<article style={{width:80,height:60,flexShrink:0}}>One</article>';
function routes(main){
 return {"app/layout.jsx":'export default function Layout({children}){return <html><body>{children}</body></html>}',...Object.fromEntries([["app/page.jsx","../"],["app/other/page.jsx","../../"]].map(([path,rel])=>[path,
  'import React from "react";import {Target} from "'+rel+'Target.jsx";export default function Home(){return '+main+'}']))};
}
// Reuse the exact original matrix authored fixtures and revisions, including
// the other route and unaffected sibling. No matrix test filtering changes.
const globalAlign={
 router:"app", width:768, property:"align-items",label:"align items",initial:"start",next:"center",initialCss:"start",nextCss:"center",
 scope:"Across the product",scopes:["global"],container:true,native:true,
 files:{
  ...routes('<main style={{width:320}}><Target/>'+peer+'</main>'),
  "Target.jsx":'import React from "react";export function Target(){return <section id="target" style={{boxSizing:"border-box",width:300,height:120,display:"flex",flexWrap:"nowrap",alignItems:"start"}}>'+child.repeat(2)+'</section>}',
 },
 changed:"Target.jsx",before:'alignItems:"start"',after:'alignItems:"center"',
 originalRevision:"8c994f1e40c49c6e90c4e9a942f053598f0cc36ed3437347206fddc47417e5e0",modifiedRevision:"42ea2ea40e4c0cc3bbe8ce72280e522a43ced9ce5a6c6bd319e260fb5a19b4d8",
};
const moduleAlign={
 router:"app",width:768,property:"align-self",label:"vertical alignment",initial:"start",next:"center",initialCss:"start",nextCss:"center",
 scope:"Across the product",scopes:["global"],native:true,
 files:{
  ...routes('<main style={{display:"grid",width:320,gridTemplateColumns:"180px 140px",gridTemplateRows:"120px"}}><Target/>'+peer+'</main>'),
  "Target.jsx":'import React from "react";import styles from "./target.module.css";export function Target(){return <article id="target" className={styles.target}>Ready &amp; chosen</article>}',
  "target.module.css":".target {box-sizing:border-box;width:120px;height:76px;font-family:sans-serif;font-size:16px;font-weight:400;font-style:normal;line-height:24px;letter-spacing:0px;text-align:left;justify-self:start;align-self:start;color:#112233;background-color:#8899aa;border-color:#334455;border-width:2px;border-style:solid;opacity:0.8;padding:8px;border-radius:6px;}\n",
 },
 changed:"target.module.css",before:"align-self:start;",after:"align-self:center;",
 originalRevision:"181c1ee30f88e8ff0aee90a9af35fcf3112b5bada2c35bbf330b6535f49fc3ae",modifiedRevision:"0be33491a444aa864614bfd982aea2c8f5dc9742000e465805876e597152c729",
};
for(const scenario of [background,globalAlign,moduleAlign]){
 assert.equal(scenario.files[scenario.changed].split(scenario.before).length,2);
 scenario.expected={...scenario.files,[scenario.changed]:scenario.files[scenario.changed].replace(scenario.before,scenario.after)};
 if(scenario.originalRevision){
  const sha=text=>createHash("sha256").update(text).digest("hex");
  assert.equal(sha(scenario.files[scenario.changed]),scenario.originalRevision);
  assert.equal(sha(scenario.expected[scenario.changed]),scenario.modifiedRevision);
 }
}
function command(req){
 if(req.method()!=="POST"||!req.url().endsWith("/rpc"))return null;
 const tuple=req.postDataJSON();
 return Array.isArray(tuple)&&tuple[0]==="command"?{tuple,req,payload:JSON.parse(tuple[2])}:null;
}
async function setup(t,scenario){
 const {router,width,property,label,initial,next,initialCss,nextCss,scope,scopes,container,files,expected}=scenario;
 // Stop both servers before deleting their authored/dependency trees.
 const cleanup=[],owner={after:fn=>cleanup.push(fn)};
 t.after(async()=>{
  const failures=[];
  for(const fn of cleanup.reverse())try{await fn();}catch(e){failures.push(e);}
  if(failures.length)throw new AggregateError(failures,"readiness fixture cleanup failed");
 });
 const f=await fixture(owner,{missing:true});
 await symlink(process.env.QUIL_NEXT_MODULES??join(process.cwd(),"node_modules"),join(f.root,"node_modules"),"dir");
 await f.write("package.json",JSON.stringify({...JSON.parse(f.pkg),scripts:{dev:"next dev --turbopack"},dependencies:{next:"*",react:"*","react-dom":"*"}}));
 await mkdir(join(f.root,router));
 for(const [path,text] of Object.entries(files)){
  if(path.includes("/"))await mkdir(join(f.root,path.slice(0,path.lastIndexOf("/"))),{recursive:true});
  await f.write(path,text);
 }
 const native=scenario.native?await nativeNext(owner,f.root,"turbopack"):null;
 const state=await mkdtemp(join(tmpdir(),"quil-render-readiness-"));
 owner.after(()=>rm(state,{recursive:true,force:true}));
 const a=await studio(owner,f.root,{state});
 a.page.setDefaultTimeout(35000);
 await a.button("Review dev").waitFor();await a.runtime.agent("connect");await a.launch();
 await a.frame.locator("#target").waitFor();
 const viewport=a.live.getByLabel("Viewport width");
 await viewport.fill(String(width));
 await a.page.waitForFunction(w=>document.querySelector('iframe[title="Imported application"]')?.style.width===w+"px",width);
 const origin=new URL(await a.live.locator("iframe").getAttribute("src")).origin, commands=[];
 a.page.on("request",req=>{const c=command(req);if(c)commands.push(c);});
 const response=async(action,act)=>{
  const pending=a.page.waitForResponse(r=>command(r.request())?.payload.action===action);
  await act();
  const result=await(await pending).json();
  assert.equal(result.ok,true,JSON.stringify(result.error));return result.value;
 };
 const rpc=async payload=>{
  assert.ok(commands[0],"real command session required");
  const {tuple,req}=commands[0],headers=req.headers();
  return a.page.evaluate(async({tuple,payload,headers})=>{
   const r=await fetch("/rpc",{method:"POST",headers:{"Content-Type":"application/json","X-Quil-Version":headers.version,Authorization:headers.auth},body:JSON.stringify(["command",tuple[1],JSON.stringify(payload)])});
   return r.json();
  },{tuple,payload,headers:{version:headers["x-quil-version"],auth:headers.authorization}});
 };
 const settled=async id=>{
  const deadline=Date.now()+30000; // Allow the full 25s host verification budget.
  while(Date.now()<deadline){
   const r=await rpc({action:"status",command:id});assert.equal(r.ok,true,JSON.stringify(r.error));
   if(!["preparing","editing","saving","verifying"].includes(r.value.state))return r.value;
   await new Promise(r=>setTimeout(r,150));
  }
  assert.fail("command failed to settle");
 };
 const frame=()=>a.page.frames().find(x=>x!==a.page.mainFrame()&&x.url().startsWith(origin));
 await frame().waitForFunction(w=>innerWidth===w,width);
 const select=async()=>{
  const deadline=Date.now()+35000;let last;
  do{
   try{
    await a.live.getByText("Live",{exact:true}).waitFor({timeout:2500});
    const edit=a.live.getByRole("button",{name:"Edit",exact:true});if(await edit.count())await edit.click({timeout:2500});
    const nav=a.live.getByRole("navigation",{name:"Element hierarchy"});
    if(container){
     await a.frame.locator("#target article").first().click({timeout:2500});
     await nav.locator("strong").filter({hasText:/^article$/}).waitFor({timeout:2500});
     await nav.getByRole("button",{name:"section",exact:true}).click({timeout:2500});
     await nav.locator("strong").filter({hasText:/^section$/}).waitFor({timeout:2500});
    }else{
     await a.frame.locator("#target").click({timeout:2500});
     await nav.locator("strong").filter({hasText:/^article$/}).waitFor({timeout:2500});
    }
    return;
   }catch(error){if(!/Timeout|navigation|detached|Execution context was destroyed/.test(error.message))throw error;last=error.message;await a.page.waitForTimeout(150);}
  }while(Date.now()<deadline);assert.fail("Could not reacquire live selection: "+last);
 };
 const rendered=css=>frame().waitForFunction(({property,css})=>getComputedStyle(document.querySelector("#target")).getPropertyValue(property)===css,{property,css});
 const read=async()=>Object.fromEntries(await Promise.all(Object.keys(files).map(async path=>[path,await readFile(join(f.root,path),"utf8")])));
 const independent=async(css,route="/",onlyNative=false)=>{
  const origins=onlyNative?[native.origin]:[origin,...(native?[native.origin]:[])];
  for(const targetOrigin of origins){
   const p=await a.page.context().browser().newPage({viewport:{width,height:900}});
   try{
    const nav=await p.goto(targetOrigin+route);assert.equal(nav?.status(),200,native?.log());
    if(targetOrigin===native?.origin)assert.equal(await p.locator("[data-quil-site]").count(),0,"native project must not be instrumented");
    if(!native){
     assert.equal(await p.locator("#target").evaluate((node,p)=>getComputedStyle(node).getPropertyValue(p),property),css);
     assert.equal(await p.locator("#peer").evaluate(node=>getComputedStyle(node).color),"rgb(68, 85, 102)");
    }
    await p.waitForFunction(({property,css,width})=>{
     const target=document.querySelector("#target"),peer=document.querySelector("#peer");
     if(!target||!peer)return false;
     const p=getComputedStyle(peer),box=peer.getBoundingClientRect();
     return getComputedStyle(target).getPropertyValue(property)===css&&target.getBoundingClientRect().width>0&&target.getBoundingClientRect().height>0&&
      p.color==="rgb(68, 85, 102)"&&p.fontSize==="14px"&&box.width===80&&box.height===50&&peer.textContent==="Peer unchanged"&&innerWidth===width;
    },{property,css,width},{timeout:35000});
   }finally{await p.close();}
  }
 };
 const geometry=()=>frame().locator("#target").evaluate((node,container)=>(container?[...node.children]:[node]).map(el=>{const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height]}),!!container);
 const journal=async()=>(await readdir(state,{recursive:true})).filter(x=>x.endsWith(".json")).length;
 if(native)await independent(initialCss,"/",true);
 const before=await geometry();
 await select();await a.live.getByLabel("Size property").selectOption(property);
 const cap=await response("capabilities",()=>a.button("Adjust "+label+" live").click());
 assert.equal(cap.value,initial);assert.deepEqual(cap.scopes,scopes);
 const panel=a.live.getByRole("region",{name:"Live "+label+" adjustment"});
 const started=await response("begin",()=>panel.getByRole("button",{name:scope,exact:true}).click());
 await panel.getByLabel("Live "+label+" value").fill(next);await rendered(nextCss);
 if(native){
  const after=await geometry();
  assert.notDeepEqual(after.map(r=>r.slice(0,2)),before.map(r=>r.slice(0,2)),"alignment must visibly move");
  assert.deepEqual(after.map(r=>r.slice(2)),before.map(r=>r.slice(2)),"alignment cannot resize protected boxes");
 }
 assert.deepEqual(await read(),files);
 await panel.getByRole("button",{name:"Apply "+label,exact:true}).click();
 const saved=await settled(started.command);assert.equal(saved.state,"verified",JSON.stringify(saved));assert.deepEqual(await read(),expected);
 if(native){await independent(nextCss);await independent(nextCss,"/other");}
 await select();
 const undone=await response("undo",()=>a.button("Undo "+label+" adjustment").click());
 assert.equal((await settled(undone.command)).state,"verified");assert.deepEqual(await read(),files);
 if(native)await independent(initialCss,"/other");
 await select();
 return {...a,origin,commands,response,settled,read,journal,frame,independent};
}

for(const scenario of [background,globalAlign,moduleAlign])
 for(const mode of scenario===background?["transient font","unready font","settled mismatch"]:["transient font"])
 test("Next Turbopack "+scenario.router+" "+scenario.label+" redo: "+mode,{timeout:180000},async t=>{
  const {property,label,next,nextCss,expected}=scenario;
  const a=await setup(t,scenario);
  const font=await readFile(join(process.cwd(),"node_modules/@fontsource/inter/files/inter-latin-400-normal.woff2"));
  let unlock,held=false,requestId,received=[],sampled=false;
  const gate=new Promise(r=>unlock=r);
  t.after(()=>unlock());
  await a.page.route("**/quil-probe-font.woff2",async route=>{
   held=true;await gate;
   await route.fulfill({status:200,contentType:"font/woff2",body:font});
  });
  // For both routers, begin the real delayed font from the fresh frame's
  // load event so the first authenticated verification cannot outrun the
  // controlled load. No font starts on the old (undo) document.
  if(mode==="transient font"||mode==="unready font")await a.page.addInitScript(({origin,property,nextCss})=>{
   if(location.origin!==origin)return;
   window.addEventListener("load",()=>{
    const node=document.querySelector("#target");
    if(!node||getComputedStyle(node).getPropertyValue(property)!==nextCss||window.__quilProbeFont)return;
    const font=new FontFace("QuilProbe","url('/quil-probe-font.woff2')");
    document.fonts.add(font);font.load().catch(()=>{});
    window.__quilProbeFont=true;
   },{once:true});
  },{origin:a.origin,property,nextCss});
  await a.page.route("**/rpc",async route=>{
   const tuple=route.request().postDataJSON();
   if(tuple[0]==="inspection"&&tuple[2]==="poll"){
    const upstream=await route.fetch();
    const query=(await upstream.json())?.value;
    if(query?.tool==="command_verify"&&query.check?.property===property&&query.check.value===next){
     // Wait for full page load and the actual new live bridge. Starting a font
     // before the iframe loads would only exercise the frame-readiness guard.
     const live=await a.live.getByText("Live",{exact:true}).count();
     if((live||held)&&a.frame()&&(!sampled||mode==="unready font"||mode==="transient font"&&received.length<4)){
      const result=await a.frame().locator("#target").evaluate((node,{site,mode,property,nextCss})=>{
       if(document.readyState!=="complete"||node.getAttribute("data-quil-site")!==site||
         getComputedStyle(node).getPropertyValue(property)!==nextCss)return null;
       if(mode==="settled mismatch"){
        if(document.fonts.status!=="loaded")return null;
        node.style.backgroundColor="#010203";
        return getComputedStyle(node).backgroundColor;
       }
       if(!window.__quilProbeFont){
        const font=new FontFace("QuilProbe","url('/quil-probe-font.woff2')");
        document.fonts.add(font);font.load().catch(()=>{});
        window.__quilProbeFont=true;
       }
       return document.fonts.status;
      },{site:query.check.site,mode,property,nextCss},{timeout:500}).catch(error=>{
       if(/navigation|detached|Timeout|Execution context was destroyed/.test(error.message))return null;
       throw error;
      });
      if(result!==null){
       assert.equal(result,mode==="settled mismatch"?"rgb(1, 2, 3)":"loading");
       sampled=true;requestId=query.request;
      }
     }
    }
    await route.fulfill({response:upstream});
   }else if(tuple[0]==="inspection"&&tuple[2]!=="poll"&&JSON.parse(tuple[2]).request===requestId){
    received.push(JSON.parse(tuple[2]).value);
    if(mode==="transient font"&&(received.at(-1)!=="waiting"||received.length>=4))unlock();
    await route.continue();
   }else await route.continue();
  });
  let result;
  try{
   const redone=await a.response("redo",()=>a.button("Redo "+label+" adjustment").click());
   result=await a.settled(redone.command);
   assert.ok(sampled,"verification sampled the exact mounted new revision: "+JSON.stringify(result));
   assert.ok(result.receipt?.transaction);
   if(scenario.modifiedRevision){assert.equal(result.receipt.after.revision,scenario.modifiedRevision);assert.equal(result.check?.revision,scenario.modifiedRevision);}
   assert.deepEqual(await a.read(),expected);assert.equal(await a.journal(),3);
   assert.equal(a.commands.filter(c=>c.payload.action==="redo").length,1);
   if(mode==="transient font"){
    assert.equal(held,true,"a genuine font request remained pending");
    assert.ok(received.length>=4&&received.every(x=>x==="waiting"),"transient missing appearance proof must stay waiting: "+JSON.stringify(received));
    assert.equal(result.state,"verified",JSON.stringify(result));
    assert.equal(result.verification,"matched");
   }else if(mode==="unready font"){
    assert.equal(held,true);
    assert.ok(received.length>=1&&received.every(x=>x==="waiting"),JSON.stringify(received));
    assert.equal(result.state,"saved-unverified",JSON.stringify(result));
    assert.equal(result.verification,"unverified");
   }else{
    assert.equal(received[0],"different","settled mismatched computed values remain terminal");
    assert.equal(result.state,"saved-unverified",JSON.stringify(result));
    assert.equal(result.verification,"different");
   }
  }finally{unlock();await a.page.unrouteAll({behavior:"wait"});}
  // Reopen both the mirror and independent original application on the actual
  // authored revision; the held font and DOM-only mismatch do not alter source.
  await a.independent(nextCss);
  if(scenario.native)await a.independent(nextCss,"/other");
  assert.deepEqual(a.errors,[]);
 });

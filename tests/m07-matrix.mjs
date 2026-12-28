// M07 acceptance matrix. Each cell uses a fresh authored app, real studio,
// the actual guarded writer and an independent browser. No mocked evidence.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, symlink } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fixture, studio } from "./live-support.mjs";
import { nativeNext } from "./next-native-support.mjs";
import { SIZE_PROPERTIES } from "../src/engine/commands/spacing.mjs";
import { appearance } from "../src/engine/commands/appearance.mjs";

const matrixFramework=process.env.QUIL_MATRIX_FRAMEWORK;
const profiles={
 vite:{framework:"vite",configured:false},
 pages:{framework:"pages",bundler:"webpack",configured:false},
 app:{framework:"app",bundler:"webpack",configured:false},
 "pages-turbo":{framework:"pages",bundler:"turbopack",configured:false},
 "app-turbo":{framework:"app",bundler:"turbopack",configured:false},
 "pages-config-webpack":{framework:"pages",bundler:"webpack",configured:true},
 "app-config-webpack":{framework:"app",bundler:"webpack",configured:true},
 "pages-config-turbo":{framework:"pages",bundler:"turbopack",configured:true},
 "app-config-turbo":{framework:"app",bundler:"turbopack",configured:true},
};
assert.ok(Object.hasOwn(profiles,matrixFramework),"known framework/compiler profile required");
const {framework,bundler,configured}=profiles[matrixFramework];
const profile=process.env.QUIL_MATRIX_PROFILE;
const width=Number(process.env.QUIL_MATRIX_WIDTH);
assert.ok(["vite","pages","app"].includes(framework));
assert.ok(["instance","global","module","page"].includes(profile));
assert.ok([390,768,1440].includes(width));
const cssModule=profile==="module", shared=profile==="global"||cssModule;
const camel=p=>p.replace(/-([a-z])/g,(_,c)=>c.toUpperCase());
const cases=[
 ["width","width",120,132,"width","120px","132px"],
 ["height","height",76,84,"height","76px","84px"],
 ["padding","padding",8,12,"padding","8px","12px"],
 ["border-radius","radius",6,10,"border-radius","6px","10px"],
 ["padding-top","top padding",8,12,"padding","8px","12px 8px 8px 8px"],
 ["padding-right","right padding",8,12,"padding","8px","8px 12px 8px 8px"],
 ["padding-bottom","bottom padding",8,12,"padding","8px","8px 8px 12px 8px"],
 ["padding-left","left padding",8,12,"padding","8px","8px 8px 8px 12px"],
 ["padding-inline","horizontal padding",8,12,"padding","8px","8px 12px 8px 12px"],
 ["padding-block","vertical padding",8,12,"padding","8px","12px 8px 12px 8px"],
 ["gap","gap",8,12,"gap","8px","12px"],
 ["row-gap","row gap",8,12,"gap","8px","12px 8px"],
 ["column-gap","column gap",8,12,"gap","8px","8px 12px"],
 ["text-align","text alignment","left","center"],
 ["justify-self","horizontal alignment","start","center"],
 ["align-self","vertical alignment","start","center"],
 ["align-items","align items","start","center"],
 ["justify-content","justify content","start","center"],
 ["font-family","font family","sans-serif","serif"],
 ["font-size","font size","16px","20px"],
 ["font-weight","font weight","400","600"],
 ["font-style","font style","normal","italic"],
 ["line-height","line height","24px","30px"],
 ["letter-spacing","letter spacing","0px","2px"],
 ["color","text color","#112233","#225577"],
 ["background-color","background color","#8899aa","#ccddee"],
 ["border-color","border color","#334455","#667788"],
 ["border-width","border width","2px","4px"],
 ["border-style","border style","solid","dashed"],
 ["opacity","opacity","0.8","0.6"],
 ["text","text","Ready & chosen","New & <copy> {ok}"],
].map(([property,name,initial,next,decl=property,old=initial,modified=next])=>({property,name,initial,next,decl,old,modified}));
assert.deepEqual([...cases.map(x=>x.property)].sort(),[...SIZE_PROPERTIES,...appearance.commandProperties].sort(),"every command property must have a fixture");
const scopeLabel={instance:"This instance",global:"Across the product",module:"Across the product",page:"This page"}[profile];
const allAlignment=["text-align","justify-self","align-self","align-items","justify-content"];
const container=p=>["gap","row-gap","column-gap","align-items","justify-content"].includes(p);
const gap=p=>["gap","row-gap","column-gap"].includes(p);
const rgb=s=>typeof s==="string"&&s.startsWith("#")?"rgb("+[1,3,5].map(i=>parseInt(s.slice(i,i+2),16)).join(", ")+")":s;
const literal=(p,v)=>["width","height","padding","border-radius","font-size","border-width"].includes(p)&&/^\d+px$/.test(v)?String(parseInt(v,10)):JSON.stringify(v);
const readSet=async(root,files)=>Object.fromEntries(await Promise.all(files.map(async f=>[f,await readFile(join(root,f),"utf8")])));
function addConfiguration(files){
 if(!configured)return;
 files["next.config.mjs"]=`const nextConfig = { reactStrictMode: true, poweredByHeader: false }; export default nextConfig;`;
 files["jsconfig.json"]=`{"compilerOptions":{"baseUrl":".","paths":{"@/*":["./*"]}}}`;
 files["postcss.config.mjs"]=`export default {plugins:{}};`;
 files["config-proof.js"]=`export const configProof = "configured-preview";`;
 for(const name of Object.keys(files)){
  if(!name.startsWith(framework+"/")||!name.endsWith(".jsx"))continue;
  files[name]='import {configProof} from "@/config-proof.js";'+files[name].replace("<main","<main data-config-proof={configProof}");
 }
}
function source(item,{wrapped=false}={}){
 const {property:p,decl,old,modified}=item, group=container(p), isText=p==="text";
 const base=group?{"box-sizing":"border-box",width:"300px",height:gap(p)?"190px":"120px",display:gap(p)?"grid":"flex",...(gap(p)?{"grid-template-columns":"100px 100px","grid-template-rows":"70px 70px"}:{"flex-wrap":"nowrap"})}
 : {"box-sizing":"border-box",width:"120px",height:"76px","font-family":"sans-serif","font-size":"16px","font-weight":"400","font-style":"normal","line-height":"24px","letter-spacing":"0px","text-align":"left","justify-self":"start","align-self":"start",color:"#112233","background-color":"#8899aa","border-color":"#334455","border-width":"2px","border-style":"solid",opacity:"0.8",padding:"8px","border-radius":"6px"};
 if(!isText)base[decl]=String(old);
 const asJSX=Object.entries(base).map(([k,v])=>camel(k)+":"+((k===decl&&["padding-top","padding-right","padding-bottom","padding-left","padding-inline","padding-block","gap","row-gap","column-gap"].includes(p))?JSON.stringify(v):literal(k,v))).join(",");
 const asCSS=Object.entries(base).map(([k,v])=>k+":"+v+";").join("");
 const attr=cssModule?"className={styles.target}":"style={{"+asJSX+"}}";
 const kid='<article style={{width:80,height:60,flexShrink:0}}>One</article>';
 const copy=p==='text-align'&&!wrapped?'One':'Ready &amp; chosen';
 const target=group?'<section id="target" '+attr+'>'+kid.repeat(gap(p)?4:2)+'</section>':'<article id="target" '+attr+'>'+copy+'</article>';
 const peer='<aside id="peer" style={{width:80,height:50,color:"#445566",fontSize:14}}>Peer unchanged</aside>';
 const main=(content)=>'<main style={{'+(group?'width:320':'display:"grid",width:320,gridTemplateColumns:"180px 140px",gridTemplateRows:"120px"')+'}}>'+content+peer+'</main>';
 const targetCode='import React from "react";'+(cssModule?'import styles from "./target.module.css";':'')+'export function Target(){return '+target+'}';
 const css=".target {"+asCSS+"}\n";
 const pageMarkup=main(shared?"<Target/>":target);
 const entry=framework==="vite"?'main.jsx':framework==="pages"?'pages/index.jsx':'app/page.jsx';
 const other=framework==="pages"?'pages/other.jsx':framework==="app"?'app/other/page.jsx':null;
 const entryCode=(markup,rel)=>framework==="vite"?
 'import React from "react";import {createRoot} from "react-dom/client";'+(shared?'import {Target} from "./Target.jsx";':'')+'createRoot(document.getElementById("root")).render('+markup+');':
 'import React from "react";'+(shared?'import {Target} from "'+rel+'Target.jsx";':'')+'export default function Home(){return '+markup+'}';
 const files={[entry]:entryCode(pageMarkup,"../")};
 if(shared)files["Target.jsx"]=targetCode;
 if(cssModule)files["target.module.css"]=css;
 if(other&&shared)files[other]=entryCode(pageMarkup,framework==="app"?"../../":"../");
 addConfiguration(files);
 const changed=isText?(shared?"Target.jsx":entry):cssModule?"target.module.css":shared?"Target.jsx":entry;
 let before,after;
 if(isText){before="Ready &amp; chosen";after="New &amp; &lt;copy&gt; &#123;ok&#125;";}
 else if(cssModule){before=decl+":"+old+";";after=decl+":"+modified+";";}
 else {
   const spacing=["padding-top","padding-right","padding-bottom","padding-left","padding-inline","padding-block","gap","row-gap","column-gap"].includes(p);
   before=camel(decl)+":"+(spacing?JSON.stringify(old):literal(decl,String(old)));
   after=camel(decl)+":"+(spacing?JSON.stringify(modified):literal(decl,String(modified)));
 }
 assert.equal(files[changed].split(before).length,2,"unique exact source slot");
 return {files,expected:{...files,[changed]:files[changed].replace(before,after)},group,route:shared&&other?"/other":"/"};
}
async function setup(t,files,stressMirror=false){
 // Stop the studio and independent native server before deleting their tree.
 // Fixture hooks register in creation order, so explicitly unwind in reverse.
 const cleanup=[];
 const owner={after:fn=>cleanup.push(fn)};
 t.after(async()=>{
   const failures=[];
   for(const fn of cleanup.reverse())try{await fn();}catch(e){failures.push(e);}
   if(failures.length)throw new AggregateError(failures,"matrix fixture cleanup failed");
 });
 const f=await fixture(owner,{missing:framework!=="vite"});
 if(framework!=="vite"){
   await symlink(process.env.QUIL_NEXT_MODULES??join(process.cwd(),"node_modules"),join(f.root,"node_modules"),"dir");
   await f.write("package.json",JSON.stringify({...JSON.parse(f.pkg),scripts:{dev:"next dev --"+bundler},dependencies:{next:"*",react:"*", "react-dom":"*"}}));
   await mkdir(join(f.root,framework),{recursive:true});
   if(framework==="app")await f.write("app/layout.jsx",'export default function Layout({children}){return <html><body>{children}</body></html>}');
 }
 for(const [file,content] of Object.entries(files)){
   if(file.includes("/"))await mkdir(join(f.root,file.slice(0,file.lastIndexOf("/"))),{recursive:true});
   await f.write(file,content);
 }
 const native=framework==="vite"?null:await nativeNext(owner,f.root,bundler);
 const state=await mkdtemp(join(tmpdir(),"quil-m07-matrix-"));
 owner.after(()=>rm(state,{recursive:true,force:true}));
 // Hold each transaction gap longer than the mirror's 700ms poll.
 // The first save exercises the missing entry and undo exercises the alias.
 let writes=0;
 const transactionCheckpoint=point=>{
   if(!stressMirror)return;
   if(point==="captured")writes++;
   if((writes===1 && point==="captured") || (writes===2 && point==="linked"))
     Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,800);
 };
 if(stressMirror)t.after(()=>assert.equal(writes,3,"save, undo and redo must reach the writer"));
 const app=await studio(owner,f.root,{state,transactionCheckpoint});
 app.page.setDefaultTimeout(35000);
 // Next requires agent coordination; wait for a selected workspace first.
 await app.button("Review dev").waitFor();
 if(framework!=="vite")await app.runtime.agent("connect");
 await app.launch();
 await app.frame.locator("#target").waitFor();
 if(configured)assert.equal(await app.frame.locator("main").getAttribute("data-config-proof"),"configured-preview");
 if(bundler){
   const scriptUrls=await app.frame.locator("script[src]").evaluateAll(nodes=>nodes.map(n=>n.getAttribute("src")));
   const isWebpack=scriptUrls.some(path=>/webpack(?:[-.]|\/)/.test(path));
   assert.equal(isWebpack,bundler==="webpack",JSON.stringify(scriptUrls));
   if(bundler==="turbopack")assert.ok(scriptUrls.some(path=>/turbopack/i.test(path)),JSON.stringify(scriptUrls));
 }
 const viewport=app.live.getByLabel("Viewport width");
 await viewport.fill(String(width));
 await app.page.waitForFunction(w=>document.querySelector('iframe[title="Imported application"]')?.style.width===w+"px",width);
 const deadline=Date.now()+10000;
 while(await app.frame.locator("#target").evaluate(e=>e.ownerDocument.defaultView.innerWidth)!==width){assert.ok(Date.now()<deadline,"actual frame viewport did not reach "+width);await app.page.waitForTimeout(100);}
 const origin=new URL(await app.live.locator("iframe").getAttribute("src")).origin;
 const commands=[];
 app.page.on("request",req=>{
   if(req.method()==="POST"&&req.url().endsWith("/rpc")){
    const tuple=req.postDataJSON();if(Array.isArray(tuple)&&tuple[0]==="command")commands.push({tuple,req,payload:JSON.parse(tuple[2])});
   }
 });
 const rpc=async payload=>{
   assert.ok(commands[0],"studio must establish real command session");
   const {tuple,req}=commands[0],headers=req.headers();
   return app.page.evaluate(async({tuple,payload,headers})=>{
      const r=await fetch("/rpc",{method:"POST",headers:{"Content-Type":"application/json","X-Quil-Version":headers.version,Authorization:headers.auth},body:JSON.stringify(["command",tuple[1],JSON.stringify(payload)])});return r.json();
   },{tuple,payload,headers:{version:headers["x-quil-version"],auth:headers.authorization}});
 };
 return {...app,f,state,origin,native,commands,rpc,read:()=>readSet(f.root,Object.keys(files)),journal:async()=>(await readdir(state,{recursive:true})).filter(x=>x.endsWith(".json")).length};
}
function command(req){if(req.method()!=="POST"||!req.url().endsWith("/rpc"))return null;const x=req.postDataJSON();return Array.isArray(x)&&x[0]==="command"?JSON.parse(x[2]):null;}
async function response(app,action,fn){
 const result=app.page.waitForResponse(r=>command(r.request())?.action===action,{timeout:35000});
 await fn();const body=await (await result).json();assert.equal(body.ok,true,JSON.stringify(body.error));return body.value;
}
async function settled(app,id){
 const deadline=Date.now()+30000;
 while(Date.now()<deadline){
   const r=await app.rpc({action:"status",command:id});assert.equal(r.ok,true,JSON.stringify(r));
   if(!["preparing","editing","saving","verifying"].includes(r.value.state))return r.value;
   await new Promise(r=>setTimeout(r,150));
 }
 assert.fail("command did not settle: "+id);
}
const frame=app=>{const f=app.page.frames().find(x=>x!==app.page.mainFrame()&&x.url().startsWith(app.origin));assert.ok(f);return f;};
async function select(app,item){
 // Selection is read-only. Next HMR can replace the document between
 // observing Live and clicking a source marker; reacquire it, never retry a write.
 const deadline=Date.now()+35000;let last;
 do{
  try{
   await app.live.getByText("Live",{exact:true}).waitFor({timeout:2500});
   const edit=app.live.getByRole("button",{name:"Edit",exact:true});if(await edit.count())await edit.click({timeout:2500});
   const nav=app.live.getByRole("navigation",{name:"Element hierarchy"});
   if(container(item.property)){
     await app.frame.locator("#target article").first().click({timeout:2500});
     await nav.locator("strong").filter({hasText:/^article$/}).waitFor({timeout:2500});
     await nav.getByRole("button",{name:"section",exact:true}).click({timeout:2500});
     await nav.locator("strong").filter({hasText:/^section$/}).waitFor({timeout:2500});
   }else {
     await app.frame.locator("#target").first().click({timeout:2500});
     await nav.locator("strong").filter({hasText:/^article$/}).waitFor({timeout:2500});
   }
   return;
  }catch(e){
   if(!/Timeout|navigation|detached|Execution context was destroyed/.test(e.message))throw e;
   last=e.message;await app.page.waitForTimeout(150);
  }
 }while(Date.now()<deadline);
 assert.fail("Could not reacquire live selection: "+last);
}
async function open(app,item,scope=scopeLabel){
 await select(app,item);
 await app.live.getByLabel("Size property").selectOption(item.property);
 const cap=await response(app,"capabilities",()=>app.button("Adjust "+item.name+" live").click());
 assert.equal(cap.state,"available",JSON.stringify(cap));
 assert.equal(cap.property??"padding",item.property);
 assert.equal(cap.value,item.initial);
 assert.ok(cap.scopes.includes(profile==="module"?"global":profile),JSON.stringify(cap));
 if(profile==="instance"&&(appearance.isTyped(item.property)||!["width","height","padding","border-radius"].includes(item.property)))assert.deepEqual(cap.scopes,["instance"],"no implicit page or global scope");
 if(profile==="module"||profile==="global"&&appearance.isTyped(item.property))
   assert.deepEqual(cap.scopes,["global"],"no invented local override");
 const panel=app.live.getByRole("region",{name:"Live "+item.name+" adjustment"});
 const started=await response(app,"begin",()=>panel.getByRole("button",{name:scope,exact:true}).click());
 assert.equal(started.state,"editing",JSON.stringify(started));assert.equal(started.property??"padding",item.property);
 return {panel,id:started.command,field:panel.getByLabel("Live "+item.name+(appearance.isTyped(item.property)?" value":" in pixels"))};
}
function browserSample({property:p,expected,peer}){
 const el=document.querySelector("#target"),s=document.querySelector("#peer");
 if(!el||!s)return null;
 const css=getComputedStyle(el),actual=p==="text"?el.textContent:css.getPropertyValue(p);
 const peerCSS=getComputedStyle(s),box=s.getBoundingClientRect();
 const peerActual=[s.textContent,peerCSS.color,peerCSS.fontSize,box.width,box.height];
 const children=[...el.children].map(c=>({w:c.getBoundingClientRect().width,h:c.getBoundingClientRect().height}));
 const pos=p==="text-align"?(()=>{const r=document.createRange();r.selectNodeContents(el);const b=r.getBoundingClientRect();return [b.x,b.y]})():["align-items","justify-content","gap","row-gap","column-gap"].includes(p)?[...el.children].flatMap(c=>{const b=c.getBoundingClientRect();return [b.x,b.y]}):[el.getBoundingClientRect().x,el.getBoundingClientRect().y];
 const match=actual===expected||(p==="letter-spacing"&&expected==="0px"&&actual==="normal");
 return {match,actual,visible:css.visibility==='visible'&&el.getBoundingClientRect().width>0&&el.getBoundingClientRect().height>0,peer:peerActual,peerMatches:JSON.stringify(peerActual)===JSON.stringify(peer),children,pos,viewport:innerWidth};
}
const expectedValue=(item,v)=>typeof v==="number"?v+"px":rgb(v);
const peer=["Peer unchanged","rgb(68, 85, 102)","14px",80,50];
async function observed(app,item,v){
 const args={property:item.property,expected:expectedValue(item,v),peer};
 const deadline=Date.now()+20000;let sample;
 do{
  try{sample=await frame(app).evaluate(browserSample,args);}catch(e){if(!/navigation|detached|Execution context was destroyed/.test(e.message))throw e;}
  if(sample?.match&&sample.peerMatches&&sample.viewport===width)return sample;
  await app.page.waitForTimeout(100);
 }while(Date.now()<deadline);
 assert.fail(JSON.stringify({args,sample,width}));
}
async function independent(app,item,v,route="/"){
 for(const origin of [app.origin,...(app.native?[app.native.origin]:[])]) await independentOrigin(app,item,v,route,origin);
}
async function independentOrigin(app,item,v,route,origin){
 const p=await app.page.context().browser().newPage({viewport:{width,height:900}});
 try{
   const nav=await p.goto(origin+route);
   assert.equal(nav?.status(),200,JSON.stringify({origin,route,log:app.native?.log()}));
   if(configured){
     assert.equal(await p.locator("main").getAttribute("data-config-proof"),"configured-preview");
     assert.equal(nav.headers()["x-powered-by"],undefined,"approved Next header setting must be preserved");
   }
   if(app.native?.origin===origin)assert.equal(await p.locator("[data-quil-site]").count(),0,"original app has no Quil markers");
   const deadline=Date.now()+35000;let sample,lastNavigation;
   do{
     try{
       sample=await p.evaluate(browserSample,{property:item.property,expected:expectedValue(item,v),peer});
       if(sample?.match&&sample.peerMatches&&sample.viewport===width&&sample.visible)return;
     }catch(e){
       if(!/navigation|detached|Execution context was destroyed/.test(e.message))throw e;
       lastNavigation=e.message;
     }
     await p.waitForTimeout(100);
   }while(Date.now()<deadline);
   assert.fail(JSON.stringify({origin,route,expected:expectedValue(item,v),sample,lastNavigation,nativeLog:app.native?.log()}));
 }finally{await p.close();}
}
async function history(app,item,action,expected){
 await select(app,item);
 const r=await response(app,action,()=>app.button((action==="undo"?"Undo ":"Redo ")+item.name+" adjustment").click());
 const result=await settled(app,r.command);
 assert.equal(result.state,"verified",JSON.stringify(result));assert.equal(result.property??"padding",item.property);
 assert.deepEqual(await app.read(),expected);
}
if(profile!=="page")for(const item of cases)test([matrixFramework,width,profile,item.property].join(" / "),{timeout:300000},async t=>{
 const spec=source(item),app=await setup(t,spec.files,
   matrixFramework==="app-config-turbo" && width===768 && profile==="module" && item.property==="align-self");
 const before=await observed(app,item,item.initial);
 if(app.native)await independentOrigin(app,item,item.initial,"/",app.native.origin);
 let a;
 try{a=await open(app,item);}catch(e){
   // Failed capability attempts must not produce a source change or journal.
   assert.deepEqual(await app.read(),spec.files);
   assert.equal(await app.journal(),0);
   console.log("capability refusal preserved exact source and empty journal",framework,width,profile,item.property);
   throw e;
 }
 await a.field.fill(String(item.next));
 const draft=await observed(app,item,item.next);
 if(allAlignment.includes(item.property)||gap(item.property))assert.notDeepEqual(draft.pos,before.pos,"must actually move");
 if(container(item.property))assert.deepEqual(draft.children,before.children,"child sizes must be stable");
 assert.deepEqual(await app.read(),spec.files);assert.equal(await app.journal(),0);
 await a.field.press("Escape");
 const cancel=await settled(app,a.id);assert.equal(cancel.state,"unchanged",JSON.stringify(cancel));
 await observed(app,item,item.initial);assert.deepEqual(await app.read(),spec.files);assert.equal(await app.journal(),0);
 a=await open(app,item);await a.field.fill(String(item.next));await observed(app,item,item.next);
 await a.panel.getByRole("button",{name:"Apply "+item.name,exact:true}).click();
 const saved=await settled(app,a.id);
 assert.equal(saved.state,"verified",JSON.stringify(saved));assert.equal(saved.property??"padding",item.property);
 assert.ok(saved.receipt?.transaction,JSON.stringify(saved));
 assert.deepEqual(await app.read(),spec.expected);assert.equal(await app.journal(),1);
 assert.equal(app.commands.filter(x=>x.payload.action==="commit").length,1);
 await independent(app,item,item.next);if(shared)await independent(app,item,item.next,spec.route);
 await history(app,item,"undo",spec.files);await independent(app,item,item.initial,spec.route);
 await history(app,item,"redo",spec.expected);await independent(app,item,item.next,spec.route);
 assert.equal(await app.journal(),3);assert.deepEqual(app.errors,[]);
});

// Page decisions exist only on the legacy forwarded dimension/padding/radius
// path. Do not pretend typed appearance, text or spacing have page overrides.
if(profile==="page")for(const item of cases.filter(x=>["width","height","padding","border-radius"].includes(x.property)))test([matrixFramework,width,"page",item.property].join(" / "),{timeout:300000},async t=>{
 const key=camel(item.property),initial=item.initial,next=item.next,other=initial-2;
 const defaults={width:110,height:70,padding:3,borderRadius:6};
 delete defaults[key];
 const styles=Object.entries(defaults).map(([k,v])=>k+":"+v).join(",");
 const component='import React from "react";export function Card({'+key+'='+initial+'}){return <article style={{boxSizing:"border-box",'+styles+','+key+'}}>Card</article>}';
 const markup='<main id="target" style={{width:320,display:"grid",gridTemplateColumns:"repeat(2, 150px)",gridAutoRows:"110px",alignItems:"start"}}><Card/><Card/><Card '+key+'={'+other+'}/></main>';
 const alternate='<main id="target"><Card/></main>';
 const entry=framework==="vite"?"main.jsx":framework==="pages"?"pages/index.jsx":"app/page.jsx";
 const otherFile=framework==="pages"?"pages/other.jsx":framework==="app"?"app/other/page.jsx":null;
 const source=framework==="vite"?'import React from "react";import {createRoot} from "react-dom/client";import {Card} from "./Card.jsx";createRoot(document.getElementById("root")).render(location.pathname==="/other"?'+alternate+':'+markup+');':'import React from "react";import {Card} from "../Card.jsx";export default function Home(){return '+markup+'}';
 const files={[entry]:source,"Card.jsx":component};
 if(otherFile)files[otherFile]='import React from "react";import {Card} from "'+(framework==="app"?"../../":"../")+'Card.jsx";export default function Other(){return '+alternate+'}';
 addConfiguration(files);
 const expected={...files,[entry]:files[entry].replace("<Card/><Card/>","<Card "+key+"={"+next+"}/><Card "+key+"={"+next+"}/>")};
 assert.notEqual(expected[entry],files[entry]);
 const app=await setup(t,files);
 async function selected(){
   const deadline=Date.now()+35000;let last;
   do{
    try{
      await app.live.getByText("Live",{exact:true}).waitFor({timeout:2500});
      const edit=app.live.getByRole("button",{name:"Edit",exact:true});if(await edit.count())await edit.click({timeout:2500});
      await app.frame.locator("article").nth(1).click({timeout:2500});
      await app.live.getByRole("navigation",{name:"Element hierarchy"}).locator("strong").filter({hasText:/^article$/}).waitFor({timeout:2500});
      return;
    }catch(e){
      if(!/Timeout|navigation|detached|Execution context was destroyed/.test(e.message))throw e;
      last=e.message;await app.page.waitForTimeout(150);
    }
   }while(Date.now()<deadline);
   assert.fail("Could not reacquire the second mounted card: "+last);
 }
 async function start(){
   await selected();await app.live.getByLabel("Size property").selectOption(item.property);
   const cap=await response(app,"capabilities",()=>app.button("Adjust "+item.name+" live").click());
   assert.equal(cap.state,"available",JSON.stringify(cap));assert.equal(cap.value,initial);assert.ok(cap.scopes.includes("page"),JSON.stringify(cap));
   const panel=app.live.getByRole("region",{name:"Live "+item.name+" adjustment"});
   const r=await response(app,"begin",()=>panel.getByRole("button",{name:"This page",exact:true}).click());
   assert.equal(r.state,"editing",JSON.stringify(r));assert.equal(r.property??"padding",item.property);
   return {id:r.command,panel,field:panel.getByLabel("Live "+item.name+" in pixels")};
 }
 async function rendered(values){
   await frame(app).waitForFunction(({p,values})=>JSON.stringify([...document.querySelectorAll("article")].map(el=>getComputedStyle(el).getPropertyValue(p)))===JSON.stringify(values.map(v=>v+"px")),{p:item.property,values});
 }
 async function fresh(route,values){
   for(const origin of [app.origin,...(app.native?[app.native.origin]:[])])await freshOrigin(route,values,origin);
 }
 async function freshOrigin(route,values,origin){
   const p=await app.page.context().browser().newPage({viewport:{width,height:900}});
   try{
    const nav=await p.goto(origin+route);
    assert.equal(nav?.status(),200,JSON.stringify({origin,route,log:app.native?.log()}));
    if(configured){
     assert.equal(await p.locator("main").getAttribute("data-config-proof"),"configured-preview");
     assert.equal(nav.headers()["x-powered-by"],undefined,"approved Next header setting must be preserved");
   }
   if(app.native?.origin===origin)assert.equal(await p.locator("[data-quil-site]").count(),0,"original app has no Quil markers");
    const deadline=Date.now()+35000,expected=values.map(v=>v+"px");let sample,lastNavigation;
    do{
      try{
       sample=await p.evaluate(prop=>({width:innerWidth,items:[...document.querySelectorAll("article")].map(e=>{const css=getComputedStyle(e),r=e.getBoundingClientRect();return {value:css.getPropertyValue(prop),visible:css.visibility==="visible"&&r.width>0&&r.height>0};})}),item.property);
       if(sample.width===width&&sample.items.length===expected.length&&sample.items.every((x,i)=>x.visible&&x.value===expected[i]))return;
      }catch(e){
       if(!/navigation|detached|Execution context was destroyed/.test(e.message))throw e;
       lastNavigation=e.message;
      }
      await p.waitForTimeout(100);
    }while(Date.now()<deadline);
    assert.fail(JSON.stringify({origin,route,expected,sample,lastNavigation,nativeLog:app.native?.log()}));
   }finally{await p.close();}
 }
 if(app.native){await freshOrigin("/",[initial,initial,other],app.native.origin);await freshOrigin("/other",[initial],app.native.origin);}
 let a=await start();await a.field.fill(String(next));await rendered([initial,next,other]);
 assert.deepEqual(await app.read(),files);assert.equal(await app.journal(),0);
 await a.field.press("Escape");assert.equal((await settled(app,a.id)).state,"unchanged");await rendered([initial,initial,other]);
 assert.deepEqual(await app.read(),files);assert.equal(await app.journal(),0);
 a=await start();await a.field.fill(String(next));await rendered([initial,next,other]);
 await a.panel.getByRole("button",{name:"Apply "+item.name,exact:true}).click();
 const saved=await settled(app,a.id);assert.equal(saved.state,"verified",JSON.stringify(saved));assert.deepEqual(saved.check.page.values,[next,next,other]);assert.ok(saved.receipt?.transaction);
 console.log("page scope receipt state",item.property,saved.state);
 assert.deepEqual(await app.read(),expected);assert.equal(await app.journal(),1);
 await fresh("/",[next,next,other]);await fresh("/other",[initial]);
 for(const [action,source,values] of [["undo",files,[initial,initial,other]],["redo",expected,[next,next,other]]]){
  await selected();const r=await response(app,action,()=>app.button((action==="undo"?"Undo ":"Redo ")+item.name+" adjustment").click());
  const result=await settled(app,r.command);assert.equal(result.state,"verified",JSON.stringify(result));assert.deepEqual(result.check.page.values,values);assert.equal(result.property??"padding",item.property);
  console.log("page scope "+action+" receipt state",item.property,result.state);
  assert.deepEqual(await app.read(),source);await fresh("/",values);await fresh("/other",[initial]);
 }
 assert.equal(app.commands.filter(x=>x.payload.action==="commit").length,1);
 assert.equal(await app.journal(),3);assert.deepEqual(app.errors,[]);
});

// A wrapped line is not supported by the current bounded text-align model.
// Preserve it as a refusal test, rather than deleting the original negative.
if(profile!=="page")test([matrixFramework,width,profile,"wrapped text alignment is refused without writes"].join(" / "),{timeout:180000},async t=>{
 const item=cases.find(x=>x.property==="text-align"),spec=source(item,{wrapped:true}),app=await setup(t,spec.files);
 const lines=await app.frame.locator("#target").evaluate(el=>{const range=document.createRange();range.selectNodeContents(el);return range.getClientRects().length;});
 assert.ok(lines>1,"negative fixture must actually wrap");
 await select(app,item);await app.live.getByLabel("Size property").selectOption(item.property);
 const pending=app.page.waitForResponse(r=>command(r.request())?.action==="capabilities");
 await app.button("Adjust "+item.name+" live").click();const result=await (await pending).json();
 assert.equal(result.ok,false,JSON.stringify(result));assert.equal(result.error.code,"UNSUPPORTED",JSON.stringify(result));
 assert.deepEqual(await app.read(),spec.files);assert.equal(await app.journal(),0);
 assert.deepEqual(app.errors,[]);
});

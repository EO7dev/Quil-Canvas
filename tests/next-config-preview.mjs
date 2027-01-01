// Real Webpack/Turbopack Next and independent native copies of the exact authored
// source. No mocked CSS proof, compiler event, or command receipt.
import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,readFile,symlink,rm,readdir} from "node:fs/promises";
import {join,resolve,dirname} from "node:path";
import {tmpdir} from "node:os";
import {nativeNext} from "./next-native-support.mjs";
import {chromium} from "playwright-core";
import {studio} from "./live-support.mjs";

const modules=resolve(process.env.QUIL_NEXT_MODULES??"node_modules");
const tsModules=resolve(process.env.QUIL_NEXT_TS_MODULES??modules);
const css=".card{width:120px;height:76px;background:#123456}";
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const config=(router,tailwind=false,bundler="webpack")=>({
  "package.json":JSON.stringify({name:"quil-next-config-browser",packageManager:"npm@11",scripts:{dev:"next dev --"+bundler},dependencies:{next:"16",react:"19","react-dom":"19",...(tailwind?{tailwindcss:"4","@tailwindcss/postcss":"4"}:{})}}),
  "next.config.mjs":"const nextConfig={reactStrictMode:true,poweredByHeader:false};export default nextConfig;",
  "jsconfig.json":'{"compilerOptions":{"baseUrl":".","paths":{"@/*":["./*"]}}}',
  "postcss.config.mjs":tailwind?"export default {plugins:{'@tailwindcss/postcss':{}}};":"export default {plugins:{}};",
  "card.module.css":css,
  "label.js":'export default "Alias works";',
  [router==="app"?"app/page.jsx":"pages/index.jsx"]:'import styles from "../card.module.css";import label from "@/label.js";export default function Page(){return <main><article id="target" className={styles.card} data-label={label}>Ready</article>'+(tailwind?'<aside id="utility" className="p-4 text-lg">Utility</aside>':'')+'</main>}',
  ...(router==="app"?{"app/layout.jsx":(tailwind?'import "../global.css";':'')+'export default function Layout({children}){return <html><body>{children}</body></html>}'}:tailwind?{"pages/_app.jsx":'import "../global.css";export default function App({Component,pageProps}){return <Component {...pageProps}/>}'}:{}),
  ...(tailwind?{"global.css":'@import "tailwindcss";'}:{})
});
function typedConfig(bundler,tailwind=false,starter=false){
 const files=config("app",tailwind,bundler);
 delete files["jsconfig.json"];
 delete files["next.config.mjs"];
 files["next.config.ts"]='import type {NextConfig} from "next";const nextConfig:NextConfig={reactStrictMode:true,poweredByHeader:false};export default nextConfig;';
 files["tsconfig.json"]=JSON.stringify({compilerOptions:{
   target:"ES2017",lib:["dom","dom.iterable","esnext"],allowJs:true,skipLibCheck:true,strict:true,noEmit:true,esModuleInterop:true,module:"esnext",moduleResolution:"bundler",resolveJsonModule:true,isolatedModules:true,jsx:"react-jsx",incremental:true,plugins:[{name:"next"}],paths:{"@/*":["./*"]}
 },include:["next-env.d.ts","**/*.ts","**/*.tsx",".next/types/**/*.ts",".next/dev/types/**/*.ts","**/*.mts"],exclude:["node_modules"]},null,2)+"\n";
 files["app/page.tsx"]=files["app/page.jsx"].replace('from "@/label.js"','from "@/label"');delete files["app/page.jsx"];
 files["app/layout.tsx"]=files["app/layout.jsx"];delete files["app/layout.jsx"];
 files["label.ts"]='const label:string="Alias works";export default label;';delete files["label.js"];
 if(starter){
   // Starter-shaped, deterministic local fixture: utility classes exist only
   // inside an alias-imported component; proof must match the native compiler.
   files["components/Card.tsx"]='import styles from "../card.module.css";import label from "@/label";export default function Card(){return <section><article id="target" className={styles.card} data-label={label}>Ready</article><aside id="utility" className="p-4 text-lg">Utility</aside></section>}';
   files["app/page.tsx"]='import Card from "@/components/Card";export default function Page(){return <main><Card/></main>}';
 }
 files["package.json"]=JSON.stringify({...JSON.parse(files["package.json"]),devDependencies:{typescript:"6.0.3","@types/react":"19.3.4","@types/node":"24.19.5","@types/react-dom":"19.3.0"}});
 return files;
}
async function materialize(files,fixtureModules=modules){
  const root=await mkdtemp(join(tmpdir(),"quil-config-browser-"));
  try {
    for(const [name,text] of Object.entries(files)){
      await mkdir(dirname(join(root,name)),{recursive:true});
      await writeFile(join(root,name),text);
    }
    await symlink(fixtureModules,join(root,"node_modules"),process.platform==="win32"?"junction":"dir");
    return root;
  } catch(e){await rm(root,{recursive:true,force:true});throw e;}
}
async function native(files,browser,width,tailwind=false,bundler="webpack",fixtureModules=modules){
  const root=await materialize(files,fixtureModules);
  let page;
  const stops=[];
  try {
    // The shared helper owns bounded output, strict startup evidence and
    // process-group teardown. Register its stop before deleting the tree.
    const server=await nativeNext({after:fn=>stops.push(fn)},root,bundler,{copyDependencies:Boolean(files["tsconfig.json"])});
    page=await browser.newPage();
    const response=await page.goto(server.origin);
    assert.equal(response.status(),200,server.log());
    assert.equal(await response.headerValue("x-powered-by"),null);
    const node=page.locator("#target");
    assert.equal(await node.evaluate(e=>getComputedStyle(e).width),width+"px",server.log());
    assert.equal(await node.getAttribute("data-label"),"Alias works");
    if(tailwind) assert.equal(await page.locator("#utility").evaluate(e=>getComputedStyle(e).padding),"16px");
    assert.equal(await node.getAttribute("data-quil-site"),null,"native app must not be instrumented");
    for(const [name,text] of Object.entries(files))assert.equal(await readFile(join(root,name),"utf8"),text, "native authored "+name);
  } finally {
    try {await page?.close();}finally{
      try{for(const stop of stops.reverse())await stop();}
      finally{await rm(root,{recursive:true,force:true});}
    }
  }
}
function command(req){
 if(req.method()!=="POST"||!req.url().endsWith("/rpc"))return null;
 const tuple=req.postDataJSON();
 return tuple?.[0]==="command"?JSON.parse(tuple[2]):null;
}
async function response(a,action,fn){
 const pending=a.page.waitForResponse(r=>command(r.request())?.action===action);
 await fn();const result=await (await pending).json();assert.equal(result.ok,true,JSON.stringify(result.error));return result.value;
}
async function connectAgent(a){
 let last;
 for(const delay of [0,60,140,300,600]){
  if(delay)await wait(delay);
  try{return await a.runtime.agent("connect");}
  catch(error){if(error.reason!=="BUSY")throw error;last=error;}
 }
 throw last;
}
async function configured(t,files,fixtureModules=modules){
 const root=await materialize(files,fixtureModules),state=await mkdtemp(join(tmpdir(),"quil-config-state-"));
 const a=await studio(t,root,{state});
 a.page.setDefaultTimeout(35000);
 // Explicitly stop preview and runtime before deleting the fixture (watchers
 // and compiler must release source files before teardown).
 const stop=async()=>{
  try{if(await a.button("Stop preview").count()){await a.click("Stop preview");await a.live.waitFor({state:"detached"});}}
  finally{await a.page.close();await a.runtime.stop();await rm(root,{recursive:true,force:true});await rm(state,{recursive:true,force:true});}
 };
 try{
  await a.button("Review dev").waitFor();const connection=await connectAgent(a);await a.launch();
  const requests=[];
  a.page.on("request",req=>{if(command(req))requests.push(req);});
  const raw=async args=>{
   const req=requests[0],tuple=req.postDataJSON(),headers=req.headers();
   return a.page.evaluate(async({tuple,args,headers})=>{
    const r=await fetch("/rpc",{method:"POST",headers:{"Content-Type":"application/json","X-Quil-Version":headers.version,Authorization:headers.auth},body:JSON.stringify(args[0]==="command"?["command",tuple[1],args[1]]:args),signal:AbortSignal.timeout(15000)});
    const body=await r.text();
    if(!body&&!r.ok)return {ok:false,http:r.status};
    return JSON.parse(body);
   },{tuple,args,headers:{version:headers["x-quil-version"],auth:headers.authorization}});
  };
  const rpc=payload=>raw(["command",JSON.stringify(payload)]);
  const read=async()=>Object.fromEntries(await Promise.all(Object.keys(files).map(async name=>[name,await readFile(join(root,name),"utf8")])));
  return {...a,root,state,stop,requests,rpc,raw,read,project:connection.project};
 }catch(e){await stop();throw e;}
}
async function select(a){
 const deadline=Date.now()+35000;let last;
 do{
  try{
    await a.live.getByText("Live",{exact:true}).waitFor({timeout:2500});
    const edit=a.live.getByRole("button",{name:"Edit",exact:true});
    if(await edit.count())await edit.click({timeout:2500});
    await a.frame.locator("#target").click({timeout:2500});
    await a.live.getByRole("navigation",{name:"Element hierarchy"}).locator("strong").filter({hasText:/^article$/}).waitFor({timeout:2500});
    return;
  }catch(e){if(!/Timeout|navigation|detached|Execution context was destroyed/.test(e.message))throw e;last=e.message;await wait(100);}
 }while(Date.now()<deadline);
 assert.fail("Could not reacquire live selection: "+last);
}
async function observed(a,width,tailwind=false){
 const deadline=Date.now()+35000;let last;
 do{
  try{
   const node=a.frame.locator("#target");
   const sample=await node.evaluate(e=>[getComputedStyle(e).width,e.dataset.label],undefined,{timeout:1500});
   const utility=tailwind?await a.frame.locator("#utility").evaluate(e=>getComputedStyle(e).padding):"16px";
   if(sample[0]===width+"px"&&sample[1]==="Alias works"&&utility==="16px")return;
   last={sample,utility};
  }catch(e){if(!/Timeout|navigation|detached|Execution context was destroyed/.test(e.message))throw e;last=e.message;}
  await wait(100);
 }while(Date.now()<deadline);
 assert.fail("Configured preview mismatch: "+JSON.stringify(last));
}
async function settle(a,id){
 const end=Date.now()+35000;
 do{
  const r=await a.rpc({action:"status",command:id});assert.equal(r.ok,true,JSON.stringify(r));
  if(!["preparing","editing","saving","verifying"].includes(r.value.state))return r.value;
  await wait(150);
 }while(Date.now()<end);
 assert.fail("Command did not settle: "+id);
}
async function begin(a){
 await select(a);
 await a.live.getByLabel("Size property").selectOption("width");
 const cap=await response(a,"capabilities",()=>a.button("Adjust width live").click());
 assert.equal(cap.state,"available",JSON.stringify(cap));assert.deepEqual(cap.scopes,["global"]);
 const panel=a.live.getByRole("region",{name:"Live width adjustment"});
 const cmd=await response(a,"begin",()=>panel.getByRole("button",{name:"Across the product",exact:true}).click());
 assert.equal(cmd.state,"editing");return {cmd,panel};
}
const profiles=["pages","app"].flatMap(router=>[["webpack",false],["webpack",true],["turbopack",true]].map(([bundler,tailwind])=>({router,bundler,tailwind})));
profiles.push({router:"app",bundler:"webpack",tailwind:false,typed:true},{router:"app",bundler:"turbopack",tailwind:false,typed:true},{router:"app",bundler:"turbopack",tailwind:true,typed:true,starter:true});
for(const {router,bundler,tailwind,typed,starter} of profiles)
test("Configured "+bundler+" "+router+" "+(starter?"starter-shaped TS6 aliases and Tailwind v4":typed?"TypeScript 6 aliases":tailwind?"standard Tailwind v4":"declarative/alias/PostCSS")+" persists and verifies real app",{timeout:300000},async t=>{
 const files=typed?typedConfig(bundler,tailwind,starter):config(router,tailwind,bundler),fixtureModules=typed?tsModules:modules,nativeBrowser=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium"});
 let a;
 try{
  await native(files,nativeBrowser,120,tailwind,bundler,fixtureModules);
  a=await configured(t,files,fixtureModules);
  const origin=new URL(await a.live.locator("iframe").getAttribute("src")).origin;
  assert.equal((await fetch(origin)).headers.get("x-powered-by"),null);
  await observed(a,120,tailwind);
  const {cmd,panel}=await begin(a);
  await panel.getByLabel("Live width in pixels").fill("132");
  await observed(a,132,tailwind);
  assert.deepEqual(await a.read(),files,"draft cannot modify source/config");
  await response(a,"commit",()=>panel.getByRole("button",{name:"Apply width",exact:true}).click());
  const saved=await settle(a,cmd.command);assert.equal(saved.state,"verified",JSON.stringify(saved));
  const expected={...files,"card.module.css":css.replace("120px","132px")};
  assert.deepEqual(await a.read(),expected);
  await native(await a.read(),nativeBrowser,132,tailwind,bundler,fixtureModules);
  await select(a);
  const undo=await response(a,"undo",()=>a.button("Undo width adjustment").click());
  const undone=await settle(a,undo.command);assert.equal(undone.state,"verified",JSON.stringify(undone));
  assert.deepEqual(await a.read(),files);await observed(a,120,tailwind);
  await native(await a.read(),nativeBrowser,120,tailwind,bundler,fixtureModules);
  await select(a);
  const redo=await response(a,"redo",()=>a.button("Redo width adjustment").click());
  const redone=await settle(a,redo.command);assert.equal(redone.state,"verified",JSON.stringify(redone));
  assert.deepEqual(await a.read(),expected);await observed(a,132,tailwind);
  await native(await a.read(),nativeBrowser,132,tailwind,bundler,fixtureModules);
 }finally{await nativeBrowser.close();if(a)await a.stop();}
});
test("Hidden custom PostCSS introduced during a live draft cannot commit even after rescan",{timeout:120000},async t=>{
 const files=config("app"),a=await configured(t,files);
 try{
  const {cmd,panel}=await begin(a);
  await panel.getByLabel("Live width in pixels").fill("132");
  await observed(a,132);
  const update=a.requests.map(command).filter(x=>x?.action==="update"&&x.command===cmd.command).at(-1);
  assert.ok(update&&update.sequence>0);
  await writeFile(join(a.root,".postcssrc.json"),'{"plugins":{"./width-mutating-plugin.cjs":{}}}');
  const rescan=await a.raw(["rescan",a.project]);
  assert.equal(rescan.ok,true,JSON.stringify(rescan));
  const result=await a.rpc({action:"commit",command:cmd.command,sequence:update.sequence});
  assert.ok(!result.ok||["rejected","unchanged","uncertain","invalidated"].includes(result.value?.state),JSON.stringify(result));
  await wait(1000);
  assert.deepEqual(await a.read(),files);
  assert.ok(!(await readdir(a.state,{recursive:true})).some(n=>n.endsWith("-saved.json")));
  await a.live.getByRole("status").filter({ hasText: /^Unavailable$/ }).waitFor();
  const stopReply=a.page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/rpc")&&r.request().postDataJSON()?.[0]==="stop");
  await a.click("Stop preview");
  const stopped=await (await stopReply).json();assert.equal(stopped.ok,true,JSON.stringify(stopped));
  await a.live.waitFor({state:"detached"});
  await rm(join(a.root,".postcssrc.json"));
  const rescanReply=a.page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/rpc")&&r.request().postDataJSON()?.[0]==="rescan");
  await a.click("Rescan");
  assert.equal((await (await rescanReply).json()).ok,true);
  await connectAgent(a);await a.launch();
  a.requests.length=0;
  await observed(a,120);
  const next=await begin(a);
  await next.panel.getByLabel("Live width in pixels").fill("132");
  await observed(a,132);
  await response(a,"commit",()=>next.panel.getByRole("button",{name:"Apply width",exact:true}).click());
  const saved=await settle(a,next.cmd.command);assert.equal(saved.state,"verified",JSON.stringify(saved));
  assert.deepEqual(await a.read(),{...files,"card.module.css":css.replace("120px","132px")});
 }finally{await a.stop();}
});

test("Real hidden PostCSS plugin changes native width but Quil refuses preview before any write",{timeout:120000},async t=>{
 const files=config("app");delete files["postcss.config.mjs"];
 files[".postcssrc.json"]='{"plugins":{"./width-plugin.cjs":{}}}';
 files["width-plugin.cjs"]="module.exports=()=>({postcssPlugin:'width-probe',Declaration(d){if(d.prop==='width')d.value='180px'}});module.exports.postcss=true;";
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium"});
 let root,a;
 try{
  await native(files,browser,180);
  root=await materialize(files);a=await studio(t,root);
  a.page.setDefaultTimeout(35000);
  const pending=a.page.waitForResponse(r=>r.request().method()==="POST"&&r.url().endsWith("/rpc")&&r.request().postDataJSON()?.[0]==="review");
  await a.click("Review dev");
  const result=await (await pending).json();
  assert.equal(result.ok,false,JSON.stringify(result));
  assert.equal(result.error.code,"UNSUPPORTED");
  assert.match(result.error.message,/postcssrc/i);
  assert.equal(await a.button("Approve and start").count(),0);
  assert.equal(await a.live.count(),0);
  for(const [name,text] of Object.entries(files))assert.equal(await readFile(join(root,name),"utf8"),text);
 }finally{await browser.close();if(a){await a.page.close();await a.runtime.stop();}if(root)await rm(root,{recursive:true,force:true});}
});

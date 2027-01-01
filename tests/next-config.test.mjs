import {test} from "node:test";
import {EventEmitter} from "node:events";
import assert from "node:assert/strict";
import {mkdtemp,writeFile,mkdir,rm,symlink,readFile,readdir} from "node:fs/promises";
import {join,resolve} from "node:path";
import {tmpdir} from "node:os";
import {nextConfiguration,assertNextConfiguration,materializeNextConfiguration,validateNextCss} from "../runtime/next-config.mjs";
import {createRegistry} from "../dist/project.cjs";
import {supervisor} from "../runtime/supervisor.mjs";
import {coordinator} from "../runtime/coordination.mjs";
import {ok} from "./live-support.mjs";
const unsupported=e=>e.code==="NEXT_CONFIG_UNSUPPORTED";
async function configProject(t,script="next dev --webpack"){
  // Keep fixtures rooted beside the checkout so installed dependencies are
  // available, but don't inherit compiler configuration.
  const root=await mkdtemp(join(tmpdir(),"quil-config-test-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  await writeFile(join(root,"package.json"),JSON.stringify({name:"config-test",packageManager:"npm@11",scripts:{dev:script},dependencies:{next:"16",react:"19","react-dom":"19"}}));
  await mkdir(join(root,"pages"));
  await writeFile(join(root,"pages/index.jsx"),"export default function Page(){return <article>Original</article>}");
  // Unit tests exercise review metadata only, never launch a framework.
  // Real Next is installed by the separate browser acceptance workflow.
  await mkdir(join(root,"node_modules/next"),{recursive:true});
  await writeFile(join(root,"node_modules/next/package.json"),'{"name":"next","version":"16.5.3"}');
  for(const pkg of ["typescript","@types/react","@types/node"]){
    const dir=join(root,"node_modules",pkg);await mkdir(dir,{recursive:true});
    await writeFile(join(dir,"package.json"),JSON.stringify({name:pkg,version:"6.0.3"}));
  }
  for(const name of ["typescript/lib/typescript.js","@types/react/index.d.ts","@types/node/index.d.ts"]){
    const file=join(root,"node_modules",name);
    await mkdir(join(file,".."),{recursive:true});
    await writeFile(file,"// metadata-only prerequisite fixture; never executed");
  }
  return {root,write:(name,text)=>writeFile(join(root,name),text)};
}
test("Next literal TS config and JSONC aliases preserved, no config executed",async t=>{
  const f=await configProject(t);
  const next='import type {NextConfig} from "next";\nconst nextConfig: NextConfig={reactStrictMode:true,poweredByHeader:false};\nexport default nextConfig;';
  const aliases='{ // comment\n "compilerOptions": {"baseUrl":".","paths":{"@/*":["./*"]},},\n "include":["**/*.tsx"],\n}';
  const css='export default {plugins:{}};';
  await f.write("next.config.ts",next);
  await f.write("tsconfig.json",aliases);
  await f.write("postcss.config.mjs",css);
  const snapshot=nextConfiguration(f.root);
  assert.deepEqual({...snapshot.options},{reactStrictMode:true,poweredByHeader:false});
  assert.deepEqual(Object.fromEntries(snapshot.files),{"postcss.config.mjs":css,"tsconfig.json":aliases});
  const dir=await mkdtemp(join(tmpdir(),"quil-config-copy-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  materializeNextConfiguration(dir,snapshot);
  assert.equal(await readFile(join(dir,"tsconfig.json"),"utf8"),aliases);
  assert.equal(await readFile(join(dir,"postcss.config.mjs"),"utf8"),css);
  assertNextConfiguration(f.root,snapshot);
  await f.write("tsconfig.json",aliases+"\n");
  assert.throws(()=>assertNextConfiguration(f.root,snapshot),/NEXT_CONFIG_CHANGED/);
});
test("Next commonjs literal config and static ESM config accepted",async t=>{
  const f=await configProject(t);
  await f.write("next.config.js","const config={poweredByHeader:false};module.exports=config;");
  assert.equal(nextConfiguration(f.root).options.poweredByHeader,false);
  await rm(join(f.root,"next.config.js"));
  await f.write("next.config.mjs","export default {reactStrictMode:true};");
  assert.equal(nextConfiguration(f.root).options.reactStrictMode,true);
});
for(const [name,text] of [
 ["next.config.mjs","import fs from 'node:fs'; fs.writeFileSync('CONFIG_EVALUATED','1'); export default {};"],
 ["next.config.mjs","export default {webpack(c){return c}}"],
 ["next.config.mjs","export default { ...{poweredByHeader:false} }"],
 ["next.config.mjs","export default {['poweredByHeader']:false}"],
 ["next.config.mjs","export default {poweredByHeader:true,poweredByHeader:false}"],
 ["next.config.mjs","export default {basePath:'/../dash'}"],
 ["next.config.mjs","export default {trailingSlash:'yes'}"],
 ["next.config.mjs","export default {typedRoutes:true}"],
 ["next.config.mjs","export default {env:{SECRET:'SYNTHETIC_ONLY'}}"],
 ["tsconfig.json",'{"extends":"../tsconfig.json"}'],
 ["tsconfig.json",'{"compilerOptions":{"paths":{"@/*":["../*"]}}}'],
 ["tsconfig.json",'{"compilerOptions":{"paths":{"@/*":["/var/*"]}}}'],
 ["tsconfig.json",'{"compilerOptions":{"plugins":[{"name":"custom"}]}}'],
 ["tsconfig.json",'{"compilerOptions": {}} satisfies any'],
 ["postcss.config.mjs","export default {plugins:{'./width-mutating-plugin.cjs':{}}}"],
 ["postcss.config.json",'{"plugins":{}} /* unsupported in bounded JSON profile */'],
 [".postcssrc.json",'{"plugins":{"./width-mutating-plugin.cjs":{}}}'],
 [".postcssrc.js","module.exports={plugins:{}}"],
 [".babelrc",'{"presets":["next/babel"]}'],
 ["babel.config.cjs","module.exports={}"],
 [".env.local","SECRET=SYNTHETIC_ONLY"],
 ["middleware.js","export function middleware(){}"],
 ["proxy.js","export function proxy(){}"],
 ["instrumentation-client.js","throw Error('not executed')"],
 ["tailwind.config.ts","export default {}"],
 [".browserslistrc","defaults"],
]) test("Next refuses "+name+" unsupported profile "+text.slice(0,25),async t=>{
  const f=await configProject(t);
  await f.write(name,text);
  assert.throws(()=>nextConfiguration(f.root),unsupported);
  assert.equal(await readFile(join(f.root,name),"utf8"),text);
});
test("Next refuses package-embedded PostCSS and Babel, duplicate config, symlink and inherited config",async t=>{
  const f=await configProject(t);
  const pkg=JSON.parse(await readFile(join(f.root,"package.json"),"utf8"));
  await f.write("package.json",JSON.stringify({...pkg,postcss:{plugins:{}}}));
  assert.throws(()=>nextConfiguration(f.root),unsupported);
  await f.write("package.json",JSON.stringify({...pkg,babel:{plugins:[]}}));
  assert.throws(()=>nextConfiguration(f.root),unsupported);
  await f.write("package.json",JSON.stringify(pkg));
  await f.write("next.config.js","module.exports={}");
  await f.write("next.config.mjs","export default {}");
  assert.throws(()=>nextConfiguration(f.root),unsupported);
  await rm(join(f.root,"next.config.js"));await rm(join(f.root,"next.config.mjs"));
  await symlink(join(f.root,"package.json"),join(f.root,"next.config.mjs"));
  assert.throws(()=>nextConfiguration(f.root),unsupported);
  await rm(join(f.root,"next.config.mjs"));
  const nested=join(f.root,"nested");await mkdir(nested);
  await writeFile(join(nested,"package.json"),JSON.stringify(pkg));
  await f.write(".postcssrc.json",'{"plugins":{}}');
  assert.throws(()=>nextConfiguration(nested),unsupported);
  await rm(join(f.root,".postcssrc.json"));
  await f.write("package.json",JSON.stringify({...pkg,browserslist:["ie 11"]}));
  assert.throws(()=>nextConfiguration(nested),unsupported);
});
test("Tailwind CSS directives cannot execute or escape the mirror",()=>{
  const config={tailwind:true};
  validateNextCss('@import "tailwindcss"; .card{width:120px}',config);
  for(const text of ['@config "./x.js";','@plugin "x";','@source "../external";','@reference "./style.css";','@import "../outside.css";']){
    assert.throws(()=>validateNextCss(text,config),unsupported);
  }
});
test("review metadata unit: hidden config invalidates lease and consumes launch approval without a compiler",async t=>{
  const f=await configProject(t);
  const reg=createRegistry();t.after(()=>reg.shutdown());
  const [{id}]=ok(await reg.port.discover(ok(await reg.grant(f.root))));
  ok(await reg.port.selectWorkspace(id,"npm"));
  const lease=reg.lease(id);
  const host=supervisor(reg,()=>id,"http://127.0.0.1:4200");t.after(()=>host.close());
  const review=await host.handle("review",id,"dev");
  assert.deepEqual(review.next,{compiler:"webpack",home:"/",comparison:"isolated",packages:[]});
  await f.write(".postcssrc.json",'{"plugins":{}}');
  assert.equal(lease.inputsCurrent(),false);
  await assert.rejects(host.handle("launch",id,review.grant),e=>e.fault?.code==="TRUST_REQUIRED");
  await assert.rejects(host.handle("recover",id),e=>e.fault?.code==="STALE_TARGET");
});
test("configuration introduced at staged source write leaves original bytes unchanged",async t=>{
  const f=await configProject(t);
  const reg=createRegistry();t.after(()=>reg.shutdown());
  const [{id}]=ok(await reg.port.discover(ok(await reg.grant(f.root))));
  ok(await reg.port.selectWorkspace(id,"npm"));
  const rootState=await mkdtemp(join(tmpdir(),"quil-config-journal-"));t.after(()=>rm(rootState,{recursive:true,force:true}));
  const {writeFileSync}=await import("node:fs");
  let staged=false;
  const writer=coordinator(reg,()=>id,{state:rootState,checkpoint(point){if(point==="staged"){staged=true;writeFileSync(join(f.root,".postcssrc.json"),'{"plugins":{}}');}}});
  const original=await readFile(join(f.root,"pages/index.jsx"),"utf8");
  const begun=writer.begin("pages/index.jsx",reg.lease(id).resolve("pages/index.jsx").revision);
  await assert.rejects(writer.submit(begun.change,original.replace("Original","Changed")),e=>e.reason==="STALE_REVISION");
  assert.equal(staged,true);
  assert.equal(await readFile(join(f.root,"pages/index.jsx"),"utf8"),original);
  assert.ok(!(await readdir(rootState,{recursive:true})).some(n=>n.endsWith("-saved.json")));
});

test("Next watcher ignores only generated root .next events, not hidden config",async t=>{
  const f=await configProject(t);
  const watchers=[];
  const reg=createRegistry((_path,_opts,fn)=>{
    const w=Object.assign(new EventEmitter(),{fn,close(){this.emit("close");}});
    watchers.push(w);return w;
  });
  t.after(()=>reg.shutdown());
  const [{id}]=ok(await reg.port.discover(ok(await reg.grant(f.root))));
  ok(await reg.port.selectWorkspace(id,"npm"));
  const events=[];
  const unsubscribe=ok(await reg.port.watch(id,event=>events.push(event)));t.after(unsubscribe);
  const lease=reg.lease(id);
  assert.equal(watchers.length,1);
  for(const event of ["rename","change"])for(const name of [".next",".next/dev/server/pages/_app.js",".next/build-manifest.json"])
    watchers[0].fn(event,name);
  assert.deepEqual(events,[]);
  assert.equal(lease.inputsCurrent(),true);
  await f.write(".postcssrc.json",'{"plugins":{}}');
  watchers[0].fn("rename",".postcssrc.json");
  assert.equal(lease.inputsCurrent(),false);
  assert.ok(events.includes("rescan"));
});

test("TypeScript review refuses missing compiler API or type declarations instead of auto-install",async t=>{
  const f=await configProject(t);
  await f.write("tsconfig.json",'{"compilerOptions":{"paths":{"@/*":["./*"]}}}');
  assert.ok(nextConfiguration(f.root).files.some(([n])=>n==="tsconfig.json"));
  await rm(join(f.root,"node_modules/@types/node/package.json"));
  assert.throws(()=>nextConfiguration(f.root),e=>unsupported(e)&&/installed compatible compiler API/.test(e.message));
  await writeFile(join(f.root,"node_modules/@types/node/package.json"),'{"name":"@types/node","version":"24.19.5"}');
  await rm(join(f.root,"node_modules/typescript/lib/typescript.js"));
  assert.throws(()=>nextConfiguration(f.root),e=>unsupported(e)&&/installed compatible compiler API/.test(e.message));
});
test("TypeScript source without a reviewed tsconfig cannot launch",async t=>{
  const f=await configProject(t);
  await f.write("pages/other.tsx","export default function Other(){return <span>TS</span>}");
  const reg=createRegistry();t.after(()=>reg.shutdown());
  const [{id}]=ok(await reg.port.discover(ok(await reg.grant(f.root))));
  ok(await reg.port.selectWorkspace(id,"npm"));
  const host=supervisor(reg,()=>id,"http://127.0.0.1:4200");t.after(()=>host.close());
  await assert.rejects(host.handle("review",id,"dev"),e=>e.fault?.code==="UNSUPPORTED"&&/tsconfig/.test(e.fault.message));
});

test("Next profile excludes dotenv credentials, requires explicit request hooks and pins revisions",async t=>{
  const f=await configProject(t);
  await f.write(".env.local","SECRET=DO_NOT_COPY");
  await f.write("proxy.js","export function proxy(){}");
  await f.write("quil.next.json",JSON.stringify({ignoreEnvFiles:true}));
  assert.throws(()=>nextConfiguration(f.root),unsupported);
  const flags={ignoreEnvFiles:true,allowProxy:true,ephemeralAuthSecret:true};
  await f.write("quil.next.json",JSON.stringify({...flags,publicEnv:{NEXT_PUBLIC_TITLE:"Preview"}}));
  const review=nextConfiguration(f.root);
  assert.deepEqual(review.hooks,["proxy.js"]);
  assert.equal(review.options.env.NEXT_PUBLIC_TITLE,"Preview");
  assert.ok(!JSON.stringify(review).includes("DO_NOT_COPY"));
  await f.write("proxy.js","export function proxy(){throw Error()}");
  assert.throws(()=>assertNextConfiguration(f.root,review),/NEXT_CONFIG_CHANGED/);
  for(const publicEnv of [{SECRET:"never"},{NEXT_PUBLIC_X:"$HOME"},{NEXT_PUBLIC_X:3},null]){
    await f.write("quil.next.json",JSON.stringify({...flags,publicEnv}));
    assert.throws(()=>nextConfiguration(f.root),unsupported);
  }
  await f.write("quil.next.json",JSON.stringify(flags));
  await f.write("middleware.js","export default function middleware(){}");
  assert.throws(()=>nextConfiguration(f.root),unsupported);
});
test("workspace base compiler flags stay inside explicit dependency boundary",async t=>{
  const f=await configProject(t);
  const app=join(f.root,"apps","site");
  await mkdir(app,{recursive:true});
  await writeFile(join(app,"package.json"),'{"name":"site"}');
  await writeFile(join(app,"tsconfig.json"),'{"extends":"../../tsconfig.base.json","compilerOptions":{"jsx":"react-jsx"}}');
  await f.write("tsconfig.base.json",'{"compilerOptions":{"strict":true}}');
  assert.throws(()=>nextConfiguration(app),unsupported);
  const review=nextConfiguration(app,f.root);
  assert.deepEqual(JSON.parse(review.files[0][1]),{compilerOptions:{strict:true,jsx:"react-jsx"}});
  await f.write("tsconfig.base.json",'{"compilerOptions":{"baseUrl":"."}}');
  assert.throws(()=>assertNextConfiguration(app,review,f.root),/NEXT_CONFIG_CHANGED/);
  assert.throws(()=>nextConfiguration(app,f.root),unsupported);
});
test("Next public assets are byte exact, bounded and pinned across review",async t=>{
  const {nextAssets}=await import("../runtime/next-assets.mjs");
  const f=await configProject(t);
  await mkdir(join(f.root,"public"));
  await f.write("public/hero.png",Buffer.from([0,255,2]));
  await f.write("public/.env","SECRET");
  const assets=nextAssets(f.root);
  assert.equal(assets.length,1);
  const dest=join(f.root,"copy");
  nextAssets(f.root,dest,assets);
  assert.deepEqual(await readFile(join(dest,"public/hero.png")),Buffer.from([0,255,2]));
  assert.deepEqual(await readdir(join(dest,"public")),["hero.png"]);
  await f.write("public/hero.png","changed");
  assert.throws(()=>nextAssets(f.root,join(f.root,"another"),assets),unsupported);
  await symlink(join(f.root,"package.json"),join(f.root,"public/link.png"));
  assert.throws(()=>nextAssets(f.root),unsupported);
});
test("reviewed Tailwind companion CSS and theme variables exclude plugin code and traversal",()=>{
  const c={tailwind:true,extras:["tw-animate-css","shadcn/tailwind.css"]};
  validateNextCss('@import "tw-animate-css"; @import "shadcn/tailwind.css"; @theme inline { --color-card: var(--card) }',c);
  for(const css of ['@plugin "tw-animate-css";','@import "shadcn/../other.css";','@import "other";','@import "tw-animate-css" source("../");'])
    assert.throws(()=>validateNextCss(css,c),unsupported);
});
test("parameter inputs distinguish optional, required and unsafe route segments",async()=>{
  const {fileRoute,resolveNextPath}=await import("../src/engine/project/frameworks.ts");
  const p=fileRoute("next","src/app/(admin)/teams/[id]/[[...slug]]/page.tsx").pattern;
  assert.equal(resolveNextPath(p,{":id":"42"}),"/teams/42");
  assert.equal(resolveNextPath(p,{":id":"42","*?":"a/b"}),"/teams/42/a/b");
  assert.equal(resolveNextPath("/docs/*",{}),undefined);
  for(const bad of ["","/external","a/b","..","%2f","a?b","a#b","x\\y"])
    assert.equal(resolveNextPath(p,{":id":bad}),undefined);
});

import {nextServices} from "../runtime/next-services.mjs";
test("local server settings stay out of serialized review and reject ambiguous endpoints",()=>{
  const url="postgres://preview:unique-canary@127.0.0.1:5400/demo";
  const service=nextServices({postgres:url});
  assert.equal(service.database,true);
  assert.equal(JSON.stringify(service).includes("unique-canary"),false);
  assert.equal(service.environment().POSTGRES_URL,url);
  delete service.environment().POSTGRES_URL;
  assert.equal(service.environment().POSTGRES_URL,url);
  for(const postgres of [url+"?host=elsewhere",url+"#frag",url.replace("127.0.0.1","example.org"),url.replace("preview:",""),url.replace("postgres:","http:"),url.replace("/demo","/")])
    assert.throws(()=>nextServices({postgres}),e=>!e.message.includes("unique-canary"));
});
test("mounted literal config is pinned, unsafe paths and executable options fail closed",async t=>{
  const f=await configProject(t);
  const options={basePath:"/docs/v2",trailingSlash:true,transpilePackages:["next"]};
  const set=obj=>f.write("next.config.js","module.exports="+JSON.stringify(obj));
  await set(options);
  const snap=nextConfiguration(f.root);
  assert.equal(snap.options.basePath,options.basePath);
  assert.equal(snap.options.trailingSlash,true);
  await set({...options,basePath:"/other"});
  assert.throws(()=>assertNextConfiguration(f.root,snap),/NEXT_CONFIG_CHANGED/);
  for(const opt of [{basePath:"/a/.."}, {trailingSlash:"yes"},{transpilePackages:["../ui"]},{basePath:"//bad"}]){
    await set(opt);assert.throws(()=>nextConfiguration(f.root),unsupported);
  }
  await set({assetPrefix:"/other"});
  assert.throws(()=>nextConfiguration(f.root),/assetPrefix/);
});

import {nextAssets} from "../runtime/next-assets.mjs";
test("co-located fonts are pinned, missing, changed and linked files fail before rendering",async t=>{
  const f=await configProject(t);
  const location="pages/type.woff2";
  await f.write(location,"font-a");
  await f.write("pages/unrelated.txt","private");
  const approved=nextAssets(f.root);
  assert.deepEqual(approved.map(([name])=>name),[location]);
  const output=await mkdtemp(join(tmpdir(),"quil-assets-"));
  t.after(()=>rm(output,{recursive:true,force:true}));
  await f.write(location,"font-b");
  assert.throws(()=>nextAssets(f.root,output,approved),unsupported);
  await rm(join(f.root,location));
  assert.throws(()=>nextAssets(f.root,output,approved),unsupported);
  await symlink(join(f.root,"pages/unrelated.txt"),join(f.root,location));
  assert.throws(()=>nextAssets(f.root),unsupported);
});

test("transpiled package code drift revokes review and linked dependencies are refused",async t=>{
  const f=await configProject(t);
  const pkg=JSON.parse(await readFile(join(f.root,"package.json")));
  pkg.dependencies["@repo/ui"]="*";
  await f.write("package.json",JSON.stringify(pkg));
  await f.write("next.config.js",'module.exports={transpilePackages:["@repo/ui"]}');
  const dep="node_modules/@repo/ui";
  await mkdir(join(f.root,dep),{recursive:true});
  await f.write(dep+"/package.json",'{"name":"@repo/ui"}');
  await f.write(dep+"/button.tsx","export default 1");
  const reviewed=nextConfiguration(f.root);
  await f.write(dep+"/button.tsx","export default 2");
  assert.throws(()=>assertNextConfiguration(f.root,reviewed),/NEXT_CONFIG_CHANGED/);
  await symlink(join(f.root,"pages"),join(f.root,dep,"escape"),"junction");
  assert.throws(()=>nextConfiguration(f.root),unsupported);
});

test("supervisor reaps the owned mirror when the compiler dies before readiness", {timeout:35000},async t=>{
  const f=await configProject(t);
  const base=await mkdtemp(join(tmpdir(),"quil-abrupt-"));
  const previous=process.env.TMPDIR;
  t.after(async()=>{
    if(previous===undefined)delete process.env.TMPDIR;else process.env.TMPDIR=previous;
    await rm(base,{recursive:true,force:true});
  });
  process.env.TMPDIR=base;
  await f.write("node_modules/next/index.js",`module.exports=()=>({prepare(){
    require('node:fs').writeFileSync(require('node:path').join(process.env.TMPDIR,"started"),"yes");
    process.kill(process.pid,"SIGKILL");
  }})`);
  const reg=createRegistry();t.after(()=>reg.shutdown());
  const [{id}]=ok(await reg.port.discover(ok(await reg.grant(f.root))));
  ok(await reg.port.selectWorkspace(id,"npm"));
  const stages=[];
  const host=supervisor(reg,()=>id,"http://127.0.0.1:4200",{trace:e=>stages.push(e.stage)});
  t.after(()=>host.close());
  const review=await host.handle("review",id,"dev");
  await assert.rejects(host.handle("launch",id,review.grant),e=>e.fault?.code==="PREVIEW_FAILED");
  assert.ok(stages.includes("mirror"));
  assert.equal(stages.at(-1),"closed");
  assert.deepEqual(await readdir(base),["started"]);
});

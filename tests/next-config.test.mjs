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
 ["next.config.mjs","export default {basePath:'/dash'}"],
 ["next.config.mjs","export default {trailingSlash:true}"],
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

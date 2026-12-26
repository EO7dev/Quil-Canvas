import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mirrorTurboDependencies } from "../runtime/next-turbo.mjs";

function fixture(t){
 const root=mkdtempSync(join(tmpdir(),"quil-native-deps-"));
 t.after(()=>rmSync(root,{recursive:true,force:true}));
 const source=join(root,"node_modules"), output=join(root,"copy");
 mkdirSync(source);
 return {root,source,output};
}

test("Turbopack mirrors internal packages and links without modifying the installed files",t=>{
 const {source,output}=fixture(t);
 mkdirSync(join(source,"pkg"));
 writeFileSync(join(source,"pkg","index.js"),"module.exports=42");
 // Directory links are common with pnpm and workspace package managers.
 symlinkSync(process.platform==="win32"?join(source,"pkg"):"pkg",join(source,"alias"),process.platform==="win32"?"junction":"dir");
 mirrorTurboDependencies(source,output);
 assert.equal(readFileSync(join(output,"alias","index.js"),"utf8"),"module.exports=42");
 writeFileSync(join(output,"pkg","index.js"),"changed");
 assert.equal(readFileSync(join(source,"pkg","index.js"),"utf8"),"module.exports=42");
});

test("Turbopack dependency mirror refuses an external directory symlink",t=>{
 const {root,source,output}=fixture(t);
 const outside=join(root,"outside");mkdirSync(outside);writeFileSync(join(outside,"secret.js"),"outside");
 symlinkSync(outside,join(source,"escape"),process.platform==="win32"?"junction":"dir");
 assert.throws(()=>mirrorTurboDependencies(source,output),/NEXT_DEPENDENCIES_UNSUPPORTED/);
});

test("Turbopack dependency mirror refuses broken links and existing destination",t=>{
 const {source,output}=fixture(t);
 symlinkSync(join(source,"missing"),join(source,"broken"),process.platform==="win32"?"junction":"file");
 assert.throws(()=>mirrorTurboDependencies(source,output));
 rmSync(output,{recursive:true,force:true});
 mkdirSync(output);
 assert.throws(()=>mirrorTurboDependencies(source,output),/NEXT_DEPENDENCIES_UNSUPPORTED/);
});

test("Native compiler worker retires its previous process and closes the final one",async t=>{
 const {root,source}=fixture(t);
 const {nextTurboServer}=await import("../runtime/next-turbo.mjs");
 const {createServer}=await import("node:http");
 mkdirSync(join(source,"next"));
 writeFileSync(join(source,"next","package.json"),JSON.stringify({name:"next",main:"index.js"}));
 writeFileSync(join(source,"next","index.js"),'module.exports=()=>({prepare(){},getRequestHandler(){return(req,res)=>res.end(String(process.pid))}})');
 writeFileSync(join(root,"package.json"),"{}");
 const turbo=nextTurboServer(root);
 t.after(()=>turbo.close());
 const outer=createServer((req,res)=>turbo.request(req,res));
 t.after(()=>new Promise(resolve=>outer.close(resolve)));
 await new Promise(resolve=>outer.listen(0,"127.0.0.1",resolve));
 const origin="http://127.0.0.1:"+outer.address().port;
 await turbo.restart();
 const first=Number(await (await fetch(origin)).text());
 assert.ok(Number.isInteger(first)&&first>0);
 await turbo.restart();
 const second=Number(await (await fetch(origin)).text());
 assert.ok(Number.isInteger(second)&&second>0&&second!==first);
 assert.throws(()=>process.kill(first,0),{code:"ESRCH"});
 await turbo.close();
 assert.throws(()=>process.kill(second,0),{code:"ESRCH"});
 await assert.rejects(turbo.restart(),/NEXT_BUILD_FAILED/);
});

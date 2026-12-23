import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startLocal } from "../runtime/local.mjs";

async function host(t) {
  const root = await mkdtemp(join(tmpdir(),"quil-command-transport-"));
  const state = join(root,".journal");
  await writeFile(join(root,"package.json"),JSON.stringify({name:"transport",scripts:{dev:"vite"},dependencies:{react:"*",vite:"*"}}));
  await writeFile(join(root,"main.jsx"),'export function Card(){return <article style={{padding:16}}>Card</article>}');
  const runtime = await startLocal(root,{state});
  t.after(async () => {await runtime.stop();await rm(root,{recursive:true,force:true});});
  const url = new URL(runtime.url), [port, secret] = url.hash.slice(6).split(".");
  let token = secret;
  const send = (tuple, version="0.12", headers={}) => fetch("http://127.0.0.1:"+port+"/rpc",{
    method:"POST",headers:{Origin:url.origin,Authorization:"Bearer "+token,"Content-Type":"application/json","X-Quil-Version":version,...headers},body:JSON.stringify(tuple),
  });
  const pair = await send(["pair"]);
  assert.equal(pair.status,200);
  token = (await pair.json()).token;
  return {send};
}

test("0.12 pairing retains the explicit 0.11 discovery path without exposing commands to old clients",async t => {
  const {send} = await host(t);
  for (const version of ["0.11","0.12"]) {
    const response = await send(["changes"],version);
    assert.equal(response.status,200);
    assert.deepEqual(await response.json(),{cursor:0,project:null,preview:null});
  }
  assert.equal((await send(["command","s",JSON.stringify({action:"history"})],"0.11")).status,400);
  assert.equal((await send(["changes"],"0.13")).status,400);
});

test("new command transport retains origin, credential and body boundaries",async t => {
  const {send} = await host(t);
  const tuple = ["command",crypto.randomUUID(),JSON.stringify({action:"history"})];
  assert.equal((await send(tuple,"0.12",{Origin:"https://foreign.invalid"})).status,403);
  assert.equal((await send(tuple,"0.12",{Authorization:"Bearer invalid"})).status,401);
  assert.equal((await send(tuple,"0.12",{"Content-Type":"text/plain"})).status,400);
  assert.equal((await send(["command","s","x".repeat(4100)])).status,400);
  assert.equal((await send(["command","s",{}])).status,400);
  const absent = await send(["command",crypto.randomUUID(),JSON.stringify({action:"begin",command:crypto.randomUUID(),capability:crypto.randomUUID(),scope:"instance"})]);
  assert.equal(absent.status,200);
  const result = await absent.json();
  assert.equal(result.ok,false);
  assert.equal(result.error.code,"STALE_TARGET");
  assert.ok(result.error.nextAction);
});

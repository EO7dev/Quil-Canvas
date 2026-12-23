import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

const code = (await build({entryPoints:["src/engine/inspection/share.ts"],bundle:true,format:"esm",platform:"node",write:false})).outputFiles[0].text;
const { share } = await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
const query = () => ({request:crypto.randomUUID(),tool:"command_history_target",history:{command:crypto.randomUUID()}});

test("history restoration requires a current own-save guard and explicit guest capability", async () => {
  const request = query();
  let calls = 0;
  const bridge = {
    current:async()=>({ok:true,value:{document:"doc",generation:1}}),
    inspection:{available:true,commandHistoryTargetAvailable:true,restoreHistory:async()=>{calls++;return {ok:true,value:{proof:true}};}},
  };
  assert.deepEqual(await share(bridge,"session",request,{}),{request:request.request,error:"STALE_TARGET"});
  assert.deepEqual(await share(bridge,"session",request,{},()=>false),{request:request.request,error:"STALE_TARGET"});
  assert.equal(calls,0);
  bridge.inspection.commandHistoryTargetAvailable = false;
  assert.deepEqual(await share(bridge,"session",request,{},()=>true),{request:request.request,error:"UNSUPPORTED"});
  assert.equal(calls,0);
  bridge.inspection.commandHistoryTargetAvailable = true;
  assert.deepEqual(await share(bridge,"session",request,{},command=>command===request.history.command),{request:request.request,value:{proof:true}});
  assert.equal(calls,1);
});

test("revoking own-save continuity before a history reply prevents the proof from reaching the host", async () => {
  const request = query();
  let allowed = true, complete, started;
  const entered = new Promise(resolve=>{started=resolve;});
  const pending = new Promise(resolve=>{complete=resolve;});
  const bridge = {
    current:async()=>({ok:true,value:{document:"doc",generation:1}}),
    inspection:{available:true,commandHistoryTargetAvailable:true,restoreHistory:async()=>{started();return pending;}},
  };
  const result = share(bridge,"session",request,{},command=>allowed && command===request.history.command);
  await entered;
  allowed = false;
  complete({ok:true,value:{proof:true}});
  assert.deepEqual(await result,{request:request.request,error:"STALE_TARGET"});
});

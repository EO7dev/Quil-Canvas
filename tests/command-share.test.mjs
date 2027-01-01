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

test("render verification waits for an unready or retired frame without accepting lost or stale evidence", async () => {
  const request = {request:crypto.randomUUID(),tool:"command_verify",check:{}};
  let generation = 1;
  let outcome = {ok:true,value:"matched"};
  let retire = false;
  const bridge = {
    current:async()=>({ok:true,value:{document:"doc",generation}}),
    inspection:{available:true,commandPreviewAvailable:true,verifyRender:async()=>{
      if(retire) generation++;
      return outcome;
    }},
  };
  assert.deepEqual(await share(null,"session",request,{}),{request:request.request,value:"waiting"});
  bridge.inspection.available = false;
  assert.deepEqual(await share(bridge,"session",request,{}),{request:request.request,value:"waiting"});
  bridge.inspection.available = true;
  retire = true;
  assert.deepEqual(await share(bridge,"session",request,{}),{request:request.request,value:"waiting"});
  retire = false;
  outcome = {ok:false,error:{code:"TIMEOUT"}};
  assert.deepEqual(await share(bridge,"session",request,{}),{request:request.request,error:"TIMEOUT"});
  outcome = {ok:false,error:{code:"RESET_FAILED"}};
  assert.deepEqual(await share(bridge,"session",request,{}),{request:request.request,error:"RESET_FAILED"});
  outcome = {ok:true,value:"matched"};
  assert.deepEqual(await share(bridge,"session",request,{}),{request:request.request,value:"matched"});
});

test("history lookup waits for current intent evidence but refuses explicit revocation", async () => {
  const request = query();
  let calls=0, generation=1, allowed=true, retire=false;
  const bridge={
    current:async()=>({ok:true,value:{document:"doc",generation}}),
    inspection:{available:true,commandHistoryTargetAvailable:true,historyIntentReady:false,restoreHistory:async()=>{
      calls++;
      if(retire) generation++;
      return {ok:true,value:{proof:true}};
    }},
  };
  const guard=()=>allowed;
  assert.deepEqual(await share(bridge,"session",request,{},guard),{request:request.request,error:"BRIDGE_UNAVAILABLE"});
  assert.equal(calls,0);
  allowed=false;
  assert.deepEqual(await share(bridge,"session",request,{},guard),{request:request.request,error:"STALE_TARGET"});
  assert.equal(calls,0);
  allowed=true;
  bridge.inspection.historyIntentReady=true;
  retire=true;
  assert.deepEqual(await share(bridge,"session",request,{},guard),{request:request.request,error:"BRIDGE_UNAVAILABLE"});
  retire=false;
  assert.deepEqual(await share(bridge,"session",request,{},guard),{request:request.request,value:{proof:true}});
  assert.equal(calls,2);
});

test("a single live layout read retains selection refusal and rejects retired frame replies", async () => {
  const request = {request:crypto.randomUUID(),tool:"get_layout_context",instance:"selected",layout:{}};
  let generation = 0, reads = 0, retire = false;
  const bridge = {
    current:async()=>({ok:true,value:{document:"doc",generation,viewport:"view"}}),
    inspection:{
      available:true,
      selected:()=>assert.fail("duplicate full selection read"),
      layout:async id=>{
        reads++;
        if(retire) generation++;
        return id === "selected" ? {ok:true,value:{instance:id}} : {ok:false,error:{code:"STALE_TARGET"}};
      },
    },
  };
  assert.deepEqual((await share(bridge,"session",request,{})).value,{instance:"selected"});
  assert.equal(reads,1);
  assert.equal((await share(bridge,"session",{...request,instance:"old"},{})).error,"STALE_TARGET");
  retire=true;
  assert.equal((await share(bridge,"session",request,{})).error,"BRIDGE_UNAVAILABLE");
});

test("layout replies can reserve one poll without replay or cross-session delivery", async () => {
  const { inspectionChannel } = await import("../runtime/inspection-channel.mjs");
  const channel = inspectionChannel();
  const first = channel.ask("session", "get_layout_context", "instance", undefined, undefined, {});
  const query = await channel.exchange("session", "poll");
  const combined = "poll:" + JSON.stringify({ request: query.request, error: "STALE_TARGET" });
  await assert.rejects(channel.exchange("other", combined), /STALE_TARGET/);
  const refused = assert.rejects(first, /STALE_TARGET/);
  const poll = channel.exchange("session", combined);
  await refused;
  const second = channel.ask("session", "get_selection");
  const next = await poll;
  assert.equal(next.tool, "get_selection");
  await assert.rejects(channel.exchange("session", combined), /STALE_TARGET/);
  const response = JSON.stringify({ request: next.request, value: null });
  await assert.rejects(channel.exchange("session", "poll:" + response), /INVALID_INPUT/);
  assert.equal(await channel.exchange("session", response), null);
  assert.equal(await second, null);
});

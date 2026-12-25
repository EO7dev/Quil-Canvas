import { test } from "node:test";
import assert from "node:assert/strict";
import { inspectionChannel } from "../runtime/inspection-channel.mjs";

const uuid = () => crypto.randomUUID();
function proof(instance) {
  return {
    compiled:null,external:false,styles:{sheet:null,inline:true,conflict:false},
    instance,document:uuid(),generation:1,epoch:1,routeInstance:uuid(),state:0,layout:0,
    activation:null,target:{file:uuid(),site:uuid(),revision:"a".repeat(64)},parent:null,
    index:0,siblings:1,parentCount:0,count:1,tag:"article",current:"16px",specified:"16px",
    viewport:1280,viewportHeight:720,activeStates:[],interactionPreview:null,
  };
}
async function reply(channel, payload, value, code) {
  const request = channel.ask("session", "command_preview", undefined, undefined, undefined, undefined, payload);
  const outcome = code ? assert.rejects(request, new RegExp(code)) : request;
  const query = await channel.exchange("session", "poll");
  assert.deepEqual(query.command, payload);
  await channel.exchange("session", JSON.stringify({request:query.request,value}));
  return outcome;
}

test("private command preview channel binds action, command, sequence, value and source-proof instance", async t => {
  const channel = inspectionChannel();
  t.after(channel.reset);
  const command = uuid(), instance = uuid();
  const begin = {action:"begin",command,instance,property:"padding"};
  const value = {...begin,value:16,proof:proof(instance)};
  assert.deepEqual(await reply(channel, begin, value), value);
  for (const changed of [
    {...value,command:uuid()},
    {...value,instance:uuid()},
    {...value,proof:proof(uuid())},
    {...value,path:"private.jsx"},
  ]) await reply(channel, begin, changed, "BRIDGE_UNAVAILABLE");
  const update = {action:"update",command,sequence:3,value:24};
  assert.deepEqual(await reply(channel, update, {...update,instance}), {...update,instance});
  for (const changed of [
    {...update,instance,sequence:2},
    {...update,instance,value:23},
    {action:"cancel",command},
  ]) await reply(channel, update, changed, "BRIDGE_UNAVAILABLE");
});

test("private command preview refuses paths, patches, unknown fields and invalid numbers before dispatch", () => {
  const channel = inspectionChannel();
  const update = {action:"update",command:uuid(),sequence:1,value:24};
  for (const invalid of [
    {...update,path:"main.jsx"}, {...update,patch:{}},
    {...update,sequence:0}, {...update,sequence:1.5}, {...update,value:NaN},
    {...update,value:Infinity}, {...update,value:-1}, {...update,value:10001},
    {...update,command:"not-an-id"}, {action:"begin",command:uuid()},
  ]) assert.throws(() => channel.ask("s","command_preview",undefined,undefined,undefined,undefined,invalid), /INVALID_INPUT/);
});

test("private command completion permits an untouched sequence and rejects late or wrong-session replies", async t => {
  const channel = inspectionChannel();
  t.after(channel.reset);
  const command = uuid(), instance = uuid();
  const payload = {action:"finish",command,sequence:0};
  const request = channel.ask("session","command_preview",undefined,undefined,undefined,undefined,payload);
  const query = await channel.exchange("session","poll");
  const value = {...payload,instance,value:16,proof:proof(instance)};
  await assert.rejects(channel.exchange("old-session",JSON.stringify({request:query.request,value})), /STALE_TARGET/);
  await channel.exchange("session",JSON.stringify({request:query.request,value}));
  assert.deepEqual(await request,value);
  await assert.rejects(channel.exchange("session",JSON.stringify({request:query.request,value})), /STALE_TARGET/);
});

test("capture and render verification cannot substitute a target or accept an unchecked proof", async t => {
  const channel = inspectionChannel();
  t.after(channel.reset);
  const instance = uuid();
  const capture = channel.ask("s","command_capture",instance);
  const rejected = assert.rejects(capture,/BRIDGE_UNAVAILABLE/);
  const query = await channel.exchange("s","poll");
  await channel.exchange("s",JSON.stringify({request:query.request,value:proof(uuid())}));
  await rejected;
  const check = {site:uuid(),file:uuid(),revision:"b".repeat(64),external:false,tag:"article",context:{kind:"base"},property:"padding",value:24};
  assert.throws(() => channel.ask("s","command_verify",undefined,undefined,undefined,undefined,undefined,{...check,source:"x"}),/INVALID_INPUT/);
  const verify = channel.ask("s","command_verify",undefined,undefined,undefined,undefined,undefined,check);
  const badProof = assert.rejects(verify,/BRIDGE_UNAVAILABLE/);
  const verification = await channel.exchange("s","poll");
  await channel.exchange("s",JSON.stringify({request:verification.request,value:{verified:true}}));
  await badProof;
});

test("command reset and restoration failures are explicit and do not poison the next observation", async t => {
  const channel = inspectionChannel();
  t.after(channel.reset);
  const payload = {action:"cancel",command:uuid()};
  const request = channel.ask("s","command_preview",undefined,undefined,undefined,undefined,payload);
  const failed = assert.rejects(request,/RESET_FAILED/);
  const query = await channel.exchange("s","poll");
  await channel.exchange("s",JSON.stringify({request:query.request,error:"RESET_FAILED"}));
  await failed;
  const next = channel.ask("s","command_capture",uuid());
  const stale = assert.rejects(next,/STALE_TARGET/);
  channel.reset();
  await stale;
});

test("a command waits for an existing inspection read without losing its cleanup slot", async t => {
  const channel = inspectionChannel();
  t.after(channel.reset);
  const read = channel.ask("s","get_selection");
  const first = await channel.exchange("s","poll");
  const payload = {action:"cancel",command:uuid()};
  const clear = channel.askCommand("s","command_preview",undefined,undefined,undefined,undefined,payload);
  assert.throws(() => channel.ask("s","get_selection"),/BUSY/);
  await channel.exchange("s",JSON.stringify({request:first.request,value:null}));
  assert.equal(await read,null);
  const next = await channel.exchange("s","poll");
  assert.equal(next.tool,"command_preview");
  assert.deepEqual(next.command,payload);
  await channel.exchange("s",JSON.stringify({request:next.request,value:payload}));
  assert.deepEqual(await clear,payload);
});

test("reset rejects both in-flight and queued command queries without dispatching an old session", async () => {
  const channel = inspectionChannel();
  const active = channel.ask("s","get_selection");
  const failedActive = assert.rejects(active,/STALE_TARGET/);
  const queued = channel.askCommand("s","command_capture",uuid());
  const failedQueued = assert.rejects(queued,/STALE_TARGET/);
  channel.reset();
  await Promise.all([failedActive,failedQueued]);
  const next = channel.ask("next","get_selection");
  const query = await channel.exchange("next","poll");
  await channel.exchange("next",JSON.stringify({request:query.request,value:null}));
  assert.equal(await next,null);
});

test("history target recovery binds current source, parent, position, count and value before accepting proof", async t => {
  const channel = inspectionChannel();
  t.after(channel.reset);
  const evidence = {...proof(uuid()),parent:{file:uuid(),site:uuid(),revision:"b".repeat(64)},index:1,siblings:3,parentCount:1,count:3};
  const history = {command:uuid(),target:evidence.target,parent:evidence.parent,tag:evidence.tag,external:evidence.external,index:1,siblings:3,parentCount:1,count:3,value:16};
  async function exchange(value, rejected = false) {
    const pending = channel.askCommand("s","command_history_target",undefined,undefined,undefined,undefined,undefined,undefined,history);
    const outcome = rejected ? assert.rejects(pending,/BRIDGE_UNAVAILABLE/) : pending;
    const query = await channel.exchange("s","poll");
    assert.deepEqual(query.history,history);
    await channel.exchange("s",JSON.stringify({request:query.request,value}));
    return outcome;
  }
  assert.deepEqual(await exchange(evidence),evidence);
  for (const value of [
    {...evidence,target:{...evidence.target,file:uuid()}},
    {...evidence,target:{...evidence.target,site:uuid()}},
    {...evidence,target:{...evidence.target,revision:"c".repeat(64)}},
    {...evidence,parent:null},
    {...evidence,parent:{...evidence.parent,site:uuid()}},
    {...evidence,parent:{...evidence.parent,revision:"c".repeat(64)}},
    {...evidence,index:0}, {...evidence,siblings:4}, {...evidence,parentCount:2},
    {...evidence,count:4}, {...evidence,tag:"div"}, {...evidence,external:true},
    {...evidence,current:"24px"},
  ]) await exchange(value,true);
});

test("history target queries reject injected source authority and malformed identities before dispatch", () => {
  const channel = inspectionChannel();
  const evidence = proof(uuid());
  const history = {command:uuid(),target:evidence.target,parent:null,tag:"article",external:false,index:0,siblings:1,parentCount:0,count:1,value:16};
  for (const invalid of [
    {...history,path:"private.jsx"}, {...history,patch:{}}, {...history,command:"old"},
    {...history,target:{...history.target,file:"outside"}},
    {...history,target:{...history.target,path:"main.jsx"}},
    {...history,parent:{file:uuid(),site:uuid()}},
    {...history,index:1}, {...history,count:0}, {...history,value:NaN},
    {...history,value:Infinity}, {...history,value:16.5}, {...history,value:10001},
  ]) assert.throws(()=>channel.ask("s","command_history_target",undefined,undefined,undefined,undefined,undefined,undefined,invalid),/INVALID_INPUT/);
});


test("filesystem invalidation retires evidence and gives a fresh current-selection read a new request token", async t => {
  const channel = inspectionChannel();
  t.after(channel.reset);
  const pending = channel.readSelection("s", () => true);
  const first = await channel.exchange("s", "poll");
  assert.equal(first.tool, "get_selection");
  channel.reset(true);
  const next = await channel.exchange("s", "poll");
  assert.equal(next.tool, "get_selection");
  assert.notEqual(next.request, first.request);
  await assert.rejects(channel.exchange("s", JSON.stringify({request:first.request,value:null})), /STALE_TARGET/);
  await channel.exchange("s", JSON.stringify({request:next.request,value:null}));
  assert.equal(await pending, null);
});

test("source invalidation tags only local resets; hard resets, explicit stale targets and retired sessions cannot replay selection", async t => {
  for (const mode of ["hard-reset","guest-refusal","retired","capture"]) {
    const channel = inspectionChannel();
    t.after(channel.reset);
    let valid = true;
    const pending = mode === "capture" ? channel.ask("s", "command_capture", uuid()) :
      channel.readSelection("s", () => valid);
    const rejected = assert.rejects(pending, error =>
      error.reason === "STALE_TARGET" &&
      error.sourceInvalidated === (mode === "capture" || mode === "retired"));
    const first = await channel.exchange("s", "poll");
    if (mode === "guest-refusal") {
      await channel.exchange("s", JSON.stringify({request:first.request,error:"STALE_TARGET",sourceInvalidated:true}));
    } else {
      if (mode === "retired") valid = false;
      channel.reset(mode !== "hard-reset");
    }
    await rejected;
    const next = channel.ask("new", "get_selection");
    const query = await channel.exchange("new", "poll");
    assert.notEqual(query.request, first.request);
    await channel.exchange("new", JSON.stringify({request:query.request,value:null}));
    assert.equal(await next, null);
  }
});

test("source invalidation rejects a queued command and an active render check with a local reason", async t => {
  const channel = inspectionChannel();
  t.after(channel.reset);
  const check = {site:uuid(),file:uuid(),revision:"b".repeat(64),external:false,tag:"article",context:{kind:"base"},property:"padding",value:24};
  const pending = channel.ask("s","command_verify",undefined,undefined,undefined,undefined,undefined,check);
  const active = assert.rejects(pending,e=>e.reason==="STALE_TARGET"&&e.sourceInvalidated===true);
  const first = await channel.exchange("s","poll");
  const queued = channel.askCommand("s","command_capture",uuid());
  const retired = assert.rejects(queued,e=>e.reason==="STALE_TARGET"&&e.sourceInvalidated===true);
  channel.reset(true);
  await Promise.all([active,retired]);
  await assert.rejects(channel.exchange("s",JSON.stringify({request:first.request,value:"matched"})),/STALE_TARGET/);
});

test("M07b command capture, begin and history cannot substitute equal-valued properties", async t => {
  const channel = inspectionChannel();
  t.after(channel.reset);
  const instance = uuid(), command = uuid();
  const evidence = {...proof(instance),property:"width"};
  async function check(tool, value, property, history, rejected = false) {
    const pending = channel.ask("s",tool,tool === "command_capture" ? instance : undefined,
      undefined,undefined,tool === "command_capture" ? {property} : undefined,
      undefined,undefined,history);
    const outcome = rejected ? assert.rejects(pending,/BRIDGE_UNAVAILABLE/) : pending;
    const query = await channel.exchange("s","poll");
    await channel.exchange("s",JSON.stringify({request:query.request,value}));
    return outcome;
  }
  assert.deepEqual(await check("command_capture",evidence,"width"),evidence);
  for (const wrong of [{...evidence,property:"height"},proof(instance)])
    await check("command_capture",wrong,"width",undefined,true);
  await check("command_capture",evidence,"padding",undefined,true);
  // M06 proof without a property is accepted only for padding.
  const legacy = proof(instance);
  assert.deepEqual(await check("command_capture",legacy,"padding"),legacy);
  const begin = {action:"begin",command,instance,property:"width"};
  const value = {...begin,value:16,proof:evidence};
  assert.deepEqual(await reply(channel,begin,value),value);
  await reply(channel,begin,{...value,proof:{...evidence,property:"height"}},"BRIDGE_UNAVAILABLE");
  await reply(channel,begin,{...value,proof:legacy},"BRIDGE_UNAVAILABLE");
  const history = {command,target:evidence.target,parent:null,tag:evidence.tag,external:false,
    index:0,siblings:1,parentCount:0,count:1,value:16,property:"width"};
  assert.deepEqual(await check("command_history_target",evidence,undefined,history),evidence);
  await check("command_history_target",{...evidence,property:"height"},undefined,history,true);
  const {property:_,...oldHistory} = history;
  await check("command_history_target",evidence,undefined,oldHistory,true);
  assert.deepEqual(await check("command_history_target",{...evidence,property:"padding"},undefined,oldHistory),
    {...evidence,property:"padding"});
});

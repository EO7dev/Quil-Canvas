import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  readFile,
  writeFile,
  rm,
  chmod,
  symlink,
  link,
  unlink,
  mkdir,
  readdir,
} from "node:fs/promises";
import { resolve, join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { createRegistry } from "../dist/project.cjs";
import { coordinator } from "../runtime/coordination.mjs";
import { hash } from "../src/engine/project/disk.ts";
import { writeFileSync } from "node:fs";

async function fixture(t, opts = {}) {
  const base = await mkdtemp(resolve(".test-coordination-")),
    root = join(base, "app"),
    state = join(base, "state");
  t.after(() => rm(base, { recursive: true, force: true }));
  await mkdir(root);
  await writeFile(
    join(root, "package.json"),
    JSON.stringify({
      name: "ledger",
      scripts: { dev: "vite" },
      packageManager: "npm@11",
      dependencies: { vite: "*", react: "*", "react-dom": "*" },
    }),
  );
  await writeFile(join(root, "index.html"), '<div id="root"></div>');
  await writeFile(join(root, "main.jsx"), "export default 1");
  await writeFile(join(root, "app.css"), "article{}");
  const registry = createRegistry();
  t.after(() => registry.shutdown());
  const [{ id }] = (
    await registry.port.discover((await registry.grant(root)).value)
  ).value;
  assert.ok((await registry.port.selectWorkspace(id, "npm")).ok);
  const c = coordinator(registry, () => id, { state, ...opts });
  return {
    base,
    root,
    state,
    id,
    c,
    registry,
    read: () => readFile(join(root, "main.jsx"), "utf8"),
    reserve: () => c.begin("main.jsx", hash("export default 1")).change,
  };
}
test("scoped reservations, bounded changes, stale writes, replay and independent progress", async (t) => {
  let now = 0;
  const { root, c, registry, id, reserve, read } = await fixture(t, {
    now: () => now,
  });
  for (const path of [
    "../main.jsx",
    "/etc/passwd",
    "package.json",
    "main.jsx\0",
    ".git/index",
    "main.jsx/../main.jsx",
  ])
    assert.throws(() => c.begin(path, hash("")), /OUTSIDE_ROOT/);
  assert.throws(() => c.begin("main.jsx", hash("old")), /STALE_REVISION/);
  const first = reserve();
  assert.throws(reserve, /BUSY/);
  now = 300000;
  await assert.rejects(c.submit(first, "x"), /STALE_CHANGE/);
  for (const body of [null, "\ud800", "a\0", "a".repeat(524289)])
    await assert.rejects(c.submit(reserve(), body), /INVALID_PATCH/);
  await assert.rejects(c.submit(reserve(), "export default 1"), /NO_CHANGE/);
  const pending = reserve(),
    other = c.begin("app.css", hash("article{}"));
  await writeFile(join(root, "main.jsx"), "external");
  await assert.rejects(c.submit(pending, "overwrite"), /STALE_REVISION/);
  assert.equal(await read(), "external");
  const start = performance.now();
  const result = await c.submit(other.change, "article{width:30px}");
  console.log("promotion ms", performance.now() - start);
  assert.equal(result.receipt.after.revision, hash("article{width:30px}"));
  assert.equal(result.render, "unverified");
  await assert.rejects(c.submit(other.change, "duplicate"), /STALE_CHANGE/);
  assert.ok((await registry.port.rescan(id)).ok);
  assert.equal(await read(), "external");
});
test("replaced targets and hard links never write outside", async (t) => {
  for (const create of [link, symlink]) {
    const { root, base, c, reserve } = await fixture(t);
    const change = reserve(),
      external = join(base, "external"),
      file = join(root, "main.jsx");
    await writeFile(external, "export default 1");
    await unlink(file);
    await create(external, file);
    await assert.rejects(c.submit(change, "forbidden"), /OUTSIDE_ROOT/);
    assert.equal(await readFile(external, "utf8"), "export default 1");
  }
});
test("lost acknowledgement, concurrent edit during staging and crash reconciliation", async (t) => {
  for (const phase of ["staged", "renamed", "race"]) {
    const { root, c, reserve, read } = await fixture(t, {
      checkpoint(point) {
        if (phase === "race" && point === "staged")
          writeFileSync(join(root, "main.jsx"), "external");
        if (phase === point) throw Error("interrupted");
      },
    });
    await assert.rejects(
      c.submit(reserve(), "updated"),
      new RegExp(
        {
          race: "RECOVERY_REQUIRED",
          staged: "CHECK_DISK",
          renamed: "SAVED_RESPONSE_LOST",
        }[phase],
      ),
    );
    assert.equal(
      await read(),
      { race: "external", staged: "export default 1", renamed: "updated" }[
        phase
      ],
    );
    assert.ok(!(await readdir(root)).some((p) => p.endsWith(".tmp")));
  }
  for (const text of ["export default 1", "after", "unexpected"]) {
    const { root, c, state } = await fixture(t);
    const dir = join(state, hash(root));
    await mkdir(dir, { recursive: true });
    await writeFile(
      join(dir, "pending.json"),
      JSON.stringify({
        root: hash(root),
        path: "main.jsx",
        change: crypto.randomUUID(),
        before: hash("export default 1"),
        after: hash("after"),
        pid: 2147483647,
      }),
      {mode: 0o600},
    );
    if (process.platform !== "win32") {
      const journal = join(dir, "pending.json");
      await chmod(journal, 0o644);
      assert.throws(c.recover, /RECOVERY_REQUIRED/);
      await chmod(journal, 0o600);
    }
    await writeFile(join(root, "main.jsx"), text);
    if (text === "unexpected") assert.throws(c.recover, /RECOVERY_REQUIRED/);
    else
      assert.equal(
        c.recover().outcome,
        text === "after" ? "saved" : "unchanged",
      );
  }
});
for (const write of [false, true])
  test(
    "real stdio MCP client with paired studio, cooperative=" + write,
    async (t) => {
      const { root, read, base } = await fixture(t);
      const client = new Client({ name: "agent", version: "1" });
      const transport = new StdioClientTransport({
        command: process.execPath,
        args: ["runtime/mcp.mjs", root, ...(write ? ["--cooperative"] : [])],
        stderr: "pipe",
        env: { ...process.env, HOME: base },
      });
      t.after(() => client.close());
      const url = new Promise((resolve) =>
        transport.stderr.on("data", (chunk) => {
          const match = chunk
            .toString()
            .match(/http:\/\/127\.0\.0\.1:\d+\/#quil=\d+\.[a-f0-9]{64}/);
          if (match) resolve(new URL(match[0]));
        }),
      );
      await client.connect(transport);
      const expected=[
        "explain_property","get_edit_scopes","get_impact",
        "get_state_context","register_scenarios","register_identity","list_scenarios",
        "activate_scenario","verify_scenario","reset_scenario","remove_scenario",
        "get_layout_context","get_layout_constraints","get_editable_properties",
        "assess_layout_change","get_layout_impact","verify_layout","get_layout_issues",
        "get_selection","inspect_element","get_view_context","highlight_element",
        "connect","get_capabilities","get_context","register_runtime","begin_change",
        "submit_patch","verify","get_conflicts","get_status","disconnect"
      ].map(n=>"quil."+n).sort();
      // Verify the exact public surface, not a stale count. Private visual
      // authorization and other write tools must never be exposed.
      assert.deepEqual((await client.listTools()).tools.map(t=>t.name).sort(),expected);
      const tool = async (name, args = {}) => {
        const r = await client.callTool({
          name: "quil." + name,
          arguments: args,
        });
        const text = r.content[0].text;
        return r.isError ? text : JSON.parse(text);
      };
      assert.equal(await tool("connect"), "SELECT_PROJECT_IN_STUDIO");
      const { origin, hash: fragment } = await url;
      let token = fragment.split(".").at(-1);
      const rpc = async (args) =>
        (
          await fetch(origin + "/rpc", {
            method: "POST",
            headers: {
              Origin: origin,
              "X-Quil-Version": "0.11",
              Authorization: "Bearer " + token,
              "Content-Type": "application/json",
            },
            body: JSON.stringify(args),
          })
        ).json();
      token = (await rpc(["pair"])).token;
      const [{ id }] = (await rpc(["choose"])).value;
      assert.ok((await rpc(["select", id, "npm"])).ok);
      assert.equal((await tool("connect")).project, id);
      assert.deepEqual(await tool("list_scenarios"), []);
      assert.match(
        await tool("register_scenarios", { scenarios: [], script: "invalid" }),
        /invalid|unrecognized/i,
      );
      assert.equal(await tool("get_selection"), "BRIDGE_UNAVAILABLE");
      const query = { instance: crypto.randomUUID(), property: "width" };
      assert.equal(await tool("explain_property", query), "BRIDGE_UNAVAILABLE");
      for(const name of ["get_layout_context","get_editable_properties","get_layout_issues"])
        assert.equal(await tool(name,{instance:query.instance}),"BRIDGE_UNAVAILABLE");
      assert.equal(await tool("get_layout_constraints",query),"BRIDGE_UNAVAILABLE");
      for(const name of ["assess_layout_change","get_layout_impact","verify_layout"])
        assert.equal(await tool(name,{...query,value:120}),"BRIDGE_UNAVAILABLE");
      for(const [name,args] of [
        ["get_layout_context",{instance:query.instance,selector:"*"}],
        ["get_layout_constraints",{...query,property:"left"}],
        ["assess_layout_change",{...query,value:-1}],
        ["get_layout_impact",{...query,value:101,strategy:"relative"}],
        ["assess_layout_change",{...query,value:100,strategy:"auto"}],
        ["verify_layout",{...query,value:50,strategy:"relative"}],
      ]) assert.match(await tool(name,args),/invalid|unrecognized/i);
      for (const [name, args] of [
        ["get_impact", query],
        ["get_edit_scopes", { ...query, trace: "stale" }],
        ["explain_property", { ...query, property: "unknown" }],
        ["explain_property", { ...query, review: crypto.randomUUID() }],
        ["explain_property", { ...query, path: "../main.jsx" }],
      ])
        assert.match(await tool(name, args), /invalid|unrecognized/i);
      assert.equal(await tool("get_view_context"), "BRIDGE_UNAVAILABLE");
      assert.match(
        await tool("inspect_element", {
          instance: crypto.randomUUID(),
          selector: "input",
        }),
        /invalid|unrecognized/i,
      );
      const { files } = await tool("get_context");
      const { path, revision } = files.find((f) => f.path === "main.jsx");
      assert.equal(
        typeof (await tool("begin_change", { path, revision, extra: true })),
        "string",
      );
      assert.equal(
        await tool("register_runtime", { origin: "https://example.com" }),
        "INVALID_INPUT",
      );
      const held = await tool("begin_change", { path, revision });
      if (write) {
        const patch = { change: held.change, content: "export default 3" };
        assert.equal((await tool("submit_patch", patch)).state, "saved");
        assert.equal(await tool("submit_patch", patch), "STALE_CHANGE");
        assert.equal(await read(), patch.content);
        const next = await tool("get_context");
        assert.equal(
          next.files.find((f) => f.path === path).revision,
          hash(patch.content),
        );
        const reservation = await tool("begin_change", {
          path,
          revision: hash(patch.content),
        });
        await tool("disconnect");
        assert.equal((await tool("connect")).project, id);
        assert.equal(
          await tool("submit_patch", {
            change: reservation.change,
            content: "stale",
          }),
          "STALE_CHANGE",
        );
        assert.equal(await read(), patch.content);
      } else assert.equal(held, "READ_ONLY");
      assert.equal((await tool("verify")).render, "unverified");
      await tool("disconnect");
      assert.equal(await tool("get_context"), "CONNECT_REQUIRED");
    },
  );
import { isolatedChange } from "../runtime/isolated.mjs";
test(
  "Linux worker cannot modify canonical files, inherit secrets, contact the host or promote without approval",
  { skip: process.platform !== "linux" || process.arch !== "x64" },
  async (t) => {
    const { root, c, read } = await fixture(t);
    const argv = [
      "/bin/sh",
      "-ec",
      'test -z "$QUIL_PRIVATE"; test ! -e "$1"; if echo bypass > "$1";then exit 4;fi; if /usr/bin/python3 -c "import socket; socket.socket()";then exit 5;fi; printf approved > main.jsx',
      "worker",
      join(root, "main.jsx"),
    ];
    process.env.QUIL_PRIVATE = "must not leak";
    try {
      await assert.rejects(
        isolatedChange(c, "main.jsx", argv, () => false),
        /CANCELLED/,
      );
      assert.equal(await read(), "export default 1");
      await assert.rejects(
        isolatedChange(c, "main.jsx", ["/bin/false"], () => true),
        /WORKER_OR_ISOLATION_FAILED/,
      );
      await assert.rejects(
        isolatedChange(
          c,
          "main.jsx",
          ["/bin/sh", "-ec", "rm main.jsx; ln -s /etc/passwd main.jsx"],
          () => true,
        ),
      );
      const result = await isolatedChange(
        c,
        "main.jsx",
        argv,
        (review) => review.after === "approved",
      );
      assert.equal(result.state, "saved");
      assert.equal(await read(), "approved");
    } finally {
      delete process.env.QUIL_PRIVATE;
    }
  },
);

import { spawnSync } from "node:child_process";
import { startLocal } from "../runtime/local.mjs";

async function reopenAfterCrash(root,state){
  const host=await startLocal(root,{state});
  try {
    const {origin,hash}=new URL(host.url);
    let token=hash.split(".").at(-1);
    const rpc=async args=>(await fetch(origin+"/rpc",{
      method:"POST",headers:{Origin:origin,"X-Quil-Version":"0.11",
        Authorization:"Bearer "+token,"Content-Type":"application/json"},
      body:JSON.stringify(args)
    })).json();
    token=(await rpc(["pair"])).token;
    const chosen=await rpc(["choose"]);
    assert.ok(chosen.ok,JSON.stringify(chosen.error));
    const selected=await rpc(["select",chosen.value[0].id,"npm"]);
    assert.ok(selected.ok,JSON.stringify(selected.error));
  }finally{await host.stop()}
}

test(
  "a killed writer leaves recoverable disk state and no unclaimed candidate",
  { skip: process.platform === "win32" },
  async (t) => {
    for (const phase of ["journal","journaled","staged","replace","captured","installing","linked","removed","renamed","readback","published","tampered","restored","third","foreign"]) {
      const { root, state, c, read } = await fixture(t);
      const result = spawnSync(
        process.execPath,
        [
          "--input-type=module",
          "-e",
          `
    import {createRegistry} from './dist/project.cjs';
    import {coordinator} from './runtime/coordination.mjs';
    import {hash} from './src/engine/project/disk.ts';
    const [root,state,phase]=process.argv.slice(1);
    const reg=createRegistry();
    const [{id}]=(await reg.port.discover((await reg.grant(root)).value)).value;
    await reg.port.selectWorkspace(id,"npm");
    const c=coordinator(reg,()=>id,{state,checkpoint(point){if(point===phase)process.kill(process.pid,'SIGKILL')}});
    await c.submit(c.begin("main.jsx",hash("export default 1")).change,"export default 2");
  `,
          root,
          state,
          phase==="removed"?"linked":phase === "tampered" ? "staged" : ["restored","third","foreign"].includes(phase) ? "renamed" : phase,
        ],
        { timeout: 10000, encoding: "utf8" },
      );
      assert.equal(result.signal, "SIGKILL", result.stderr);
      if (phase === "tampered") {
        const candidate = join(
          root,
          (await readdir(root)).find((name) => name.endsWith(".tmp")),
        );
        await writeFile(candidate, "unrelated");
        assert.throws(c.recover, /RECOVERY_REQUIRED/);
        assert.equal(await readFile(candidate, "utf8"), "unrelated");
        assert.equal(await read(), "export default 1");
        continue;
      }
      const dir=join(state,hash(root));
      if(["removed","installing"].includes(phase)){
        if(phase==="removed")await unlink(join(root,"main.jsx"));
        for(let i=0;i<2;i++){
          assert.throws(c.recover,/RECOVERY_REQUIRED/);
          await assert.rejects(read(),{code:"ENOENT"});
          assert.deepEqual(await readdir(dir),["pending.json"]);
          const record=JSON.parse(await readFile(join(dir,"pending.json"),"utf8"));
          assert.equal(await readFile(join(root,".quil-"+record.change+".claim","before"),"utf8"),"export default 1");
        }
        continue;
      }
      if(["restored","third","foreign"].includes(phase)){
        const path=join(root,"main.jsx");
        const content=phase==="restored"?"export default 1":phase==="third"?"external":"export default 2";
        if(phase==="foreign"){
          await writeFile(path+".new",content);
          renameSync(path+".new",path);
        }else await writeFile(path,content);
        for(let i=0;i<2;i++){
          assert.throws(c.recover,/RECOVERY_REQUIRED/);
          assert.equal(await read(),content);
          assert.ok((await readdir(dir)).includes("pending.json"));
        }
        continue;
      }
      const saved=["linked","renamed","readback","published"].includes(phase);
      if(["linked","captured"].includes(phase)){
        await reopenAfterCrash(root,state);
        await reopenAfterCrash(root,state);
        assert.equal(await read(),saved?"export default 2":"export default 1");
        assert.equal(statSync(join(root,"main.jsx")).nlink,1);
        assert.deepEqual((await readdir(dir)).map(n=>n.slice(36)),[saved?"-saved.json":"-unchanged.json"]);
      }
      const recovery=c.recover();
      if(["journal","published","linked","captured"].includes(phase))assert.equal(recovery,undefined);
      else assert.equal(recovery.outcome,saved?"saved":"unchanged");
      assert.equal(await read(),saved?"export default 2":"export default 1");
      const receipts=(await readdir(dir)).filter(n=>n.endsWith("-saved.json"));
      assert.equal(receipts.length,saved?1:0);
      if(saved)assert.equal((await c.outcome(receipts[0].split("-saved")[0])).after,hash("export default 2"));
      assert.ok(!(await readdir(root)).some((name) => name.endsWith(".tmp")));
      assert.equal(c.recover(), undefined);
      assert.ok(!(await readdir(root)).some(n=>n.endsWith(".claim")));
    }
  },
);

import { renameSync, chmodSync, readFileSync, readdirSync, statSync } from "node:fs";
test("M09 same bytes under a new inode or changed mode do not authorize replacement",async t=>{
  for (const action of ["swap","chmod","cancel","expiry"]) {
    let now=0;
    const {root,c,reserve,read}=await fixture(t,{now:()=>now,checkpoint(phase){
      if(phase!=="staged")return;
      const path=join(root,"main.jsx");
      if(action==="swap"){
        writeFileSync(path+".other","export default 1");
        renameSync(path+".other",path);
      }
      if(action==="chmod")chmodSync(path,0o400);
      if(action==="cancel")c.reset();
      if(action==="expiry")now=300000;
    }});
    await assert.rejects(c.submit(reserve(),"export default 2"),/STALE_CHANGE|RECOVERY_REQUIRED|STALE_REVISION|PERMISSION_DENIED/);
    assert.equal(await read(),"export default 1");
    assert.equal((await readdir(root)).some(n=>n.endsWith(".tmp")),false);
  }
});

test("M09 exact private recovery data precedes staging and is retained after a lost reply",async t=>{
  let record;
  const {root,state,c,reserve,read}=await fixture(t,{checkpoint(phase){
    if(phase==="journaled"){
      const file=join(state,hash(root),"pending.json");
      assert.equal(statSync(file).mode & 0o077,0);
      record=JSON.parse(readFileSync(file,"utf8"));
      assert.equal(readdirSync(root).some(n=>n.endsWith(".tmp")),false);
    }
    if(phase==="published")throw Error("private path should not leak");
  }});
  const change=reserve();
  await assert.rejects(c.submit(change,"export default 2"),/^Error: SAVED_RESPONSE_LOST$/);
  assert.equal(record.version,3);
  assert.equal(record.original,"export default 1");
  assert.equal(record.candidate,"export default 2");
  assert.equal(record.change,change);
  assert.equal(await read(),"export default 2");
  assert.equal((await c.outcome(change)).outcome,"saved");
  assert.equal(c.recover(),undefined);
  assert.deepEqual(c.conflicts,[{change,path:"main.jsx",reason:"SAVED_RESPONSE_LOST"}]);
});

import fs from "node:fs";
import {syncBuiltinESMExports} from "node:module";

test("M09 partial journal, stage disk-full, permissions and syscall failure preserve the original",async t=>{
  for(const phase of ["journal","stage","flush","open","rename"]){
    const {root,c,state,reserve,read}=await fixture(t);
    const file=join(root,"main.jsx"),change=reserve();
    const method=phase==="rename"?"renameSync":phase==="open"?"openSync":phase==="flush"?"fsyncSync":"writeFileSync";
    const original=fs[method];
    const open=fs.openSync;
    const marked=new Set();
    let injected=false;
    fs.openSync=function(path,...rest){
      const stage=typeof path==="string"&&path.endsWith(".tmp");
      if(phase==="open"&&stage){injected=true;throw Object.assign(Error("test"),{code:"EACCES"})}
      const fd=open(path,...rest);
      if(stage||phase==="journal"&&String(path).endsWith("pending.json"))marked.add(fd);
      else marked.delete(fd);
      return fd;
    };
    if(method!=="openSync")fs[method]=function(...args){
      const hit=method==="renameSync"?args[0]===file:marked.has(args[0]);
      if(hit&&!injected){
        injected=true;
        if(method==="writeFileSync")original(args[0],"partial");
        throw Object.assign(Error("sensitive fixture"),{code:phase==="rename"?"EPERM":"ENOSPC"});
      }
      return original(...args);
    };
    syncBuiltinESMExports();
    try{
      await assert.rejects(c.submit(change,"export default 2"),phase==="open"||phase==="rename"?/PERMISSION_DENIED/:/DISK_FULL/);
    }finally{
      fs[method]=original;fs.openSync=open;syncBuiltinESMExports();
    }
    assert.ok(injected,phase);
    assert.equal(await read(),"export default 1");
    assert.equal((await readdir(root)).some(n=>n.endsWith(".tmp")),false);
    const names=await readdir(join(state,hash(root)));
    assert.ok(!names.some(n=>n.endsWith("-saved.json")||n==="pending.json"),JSON.stringify(names));
    await c.refreshedLease();
    assert.equal(c.recover(),undefined);
  }
});

test("M09 a torn, foreign or unknown recovery record cannot authorize another write",async t=>{
  for(const kind of ["torn","version","foreign","checksum","symlink"]){
    const {root,state,c,read,reserve,base}=await fixture(t);
    const change=reserve();
    await c.submit(change,"export default 2");
    const dir=join(state,hash(root)),saved=join(dir,change+"-saved.json"),pending=join(dir,"pending.json");
    renameSync(saved,pending);
    const entry=JSON.parse(await readFile(pending,"utf8"));
    entry.pid=2147483647;
    if(kind==="version")entry.version=42;
    if(kind==="foreign")entry.root=hash("another workspace");
    if(kind==="checksum")entry.candidate="tampered";
    await writeFile(pending,kind==="torn"?"{":JSON.stringify(entry));
    if(kind==="symlink"){
      renameSync(pending,join(base,"outside"));
      await symlink(join(base,"outside"),pending);
    }
    await c.refreshedLease();
    assert.throws(c.recover,/RECOVERY_REQUIRED/);
    assert.throws(()=>c.begin("main.jsx",hash("export default 2")),/RECOVERY_REQUIRED/);
    assert.equal(await read(),"export default 2");
  }
});

test("M09 cancellation can overtake the async evidence check, with no journal or partial writes",async t=>{
  const {c,reserve,state,root,read}=await fixture(t);
  const started=Promise.withResolvers(),ready=Promise.withResolvers(),change=reserve();
  const work=c.submit(change,"export default 2",async()=>{started.resolve();await ready.promise});
  await started.promise;
  assert.throws(reserve,/BUSY/);
  assert.equal(c.cancel(change),true);
  ready.resolve();
  await assert.rejects(work,/STALE_CHANGE/);
  assert.equal(await read(),"export default 1");
  assert.deepEqual(await readdir(join(state,hash(root))),[]);
});

test("M09 cannot substitute the staged inode even with identical bytes, or replace a target with a directory",async t=>{
  for(const kind of ["stage","directory"]){
    const {root,c,reserve,read}=await fixture(t,{checkpoint(phase){
      if(phase!=="replace")return;
      if(kind==="stage"){
        const temp=join(root,readdirSync(root).find(n=>n.endsWith(".tmp")));
        writeFileSync(temp+".other","export default 2");
        renameSync(temp+".other",temp);
      }else{
        renameSync(join(root,"main.jsx"),join(root,"retained"));
        fs.mkdirSync(join(root,"main.jsx"));
      }
    }});
    await assert.rejects(c.submit(reserve(),"export default 2"),/RECOVERY_REQUIRED/);
    if(kind==="stage"){
      assert.equal(await read(),"export default 1");
      const temp=(await readdir(root)).find(n=>n.endsWith(".tmp"));
      assert.equal(await readFile(join(root,temp),"utf8"),"export default 2");
    }else{
      assert.ok(statSync(join(root,"main.jsx")).isDirectory());
      assert.equal(await readFile(join(root,"retained"),"utf8"),"export default 1");
    }
  }
});

test("M09 a second process saving inside the final filesystem operation wins",async t=>{
  for(const action of ["write","rename","identical","delete","publish","both"]){
    const {root,c,state,reserve,read,registry,id}=await fixture(t);
    const file=join(root,"main.jsx"),change=reserve();
    const move=fs.renameSync,link=fs.linkSync;
    let hit=0;
    function compete(mode){
      const result=spawnSync(process.execPath,["-e",`
        const fs=require("node:fs"),[file,mode]=process.argv.slice(1);
        if(mode==="delete")fs.unlinkSync(file);
        else if(mode==="rename"||mode==="identical"){
          fs.writeFileSync(file+".new",mode==="identical"?"export default 1":"external");
          fs.renameSync(file+".new",file);
        }else fs.writeFileSync(file,mode==="both"?"newest":"external");
      `,file,mode]);
      assert.equal(result.status,0);
      hit++;
    }
    fs.renameSync=(from,to)=>{
      if((from===file||to===file)&&action!=="publish"&&!hit)compete(action==="both"?"write":action);
      return move(from,to);
    };
    fs.linkSync=(from,to)=>{
      if(to===file&&["publish","both"].includes(action))compete(action);
      return link(from,to);
    };
    syncBuiltinESMExports();
    try{
      await assert.rejects(c.submit(change,"export default 2"),/RECOVERY_REQUIRED/);
    }finally{fs.renameSync=move;fs.linkSync=link;syncBuiltinESMExports()}
    assert.equal(hit,action==="both"?2:1);
    if(action==="delete")await assert.rejects(read(),{code:"ENOENT"});
    else assert.equal(await read(),action==="both"?"newest":action==="identical"?"export default 1":"external");
    assert.deepEqual((await readdir(join(state,hash(root)))).filter(n=>n.endsWith(".json")),["pending.json"]);
    assert.ok((await registry.port.rescan(id)).ok);
    assert.throws(()=>c.begin("app.css",hash("article{}")),/BUSY|RECOVERY_REQUIRED/);
    if(action==="both")assert.equal(await readFile(join(root,".quil-"+change+".claim","before"),"utf8"),"external");
  }
});

test("M09 unsupported links and a denied installation cannot fall back to an overwriting rename",async t=>{
  for(const phase of ["probe","install"]){
    const {root,c,reserve,read}=await fixture(t);
    const file=join(root,"main.jsx"),change=reserve();
    const link=fs.linkSync;
    let hit=false;
    fs.linkSync=(from,to)=>{
      if(from.endsWith(".tmp")&&(phase==="probe"?to.endsWith("probe"):to===file)){
        hit=true;
        throw Object.assign(Error("denied"),{code:"EPERM"});
      }
      return link(from,to);
    };
    syncBuiltinESMExports();
    try{
      await assert.rejects(c.submit(change,"export default 2"),/PERMISSION_DENIED/);
    }finally{fs.linkSync=link;syncBuiltinESMExports()}
    assert.ok(hit);
    assert.equal(await read(),"export default 1");
    assert.equal((await c.outcome(change)).outcome,"unchanged");
    assert.ok(!readdirSync(root).some(n=>n.startsWith(".quil-")));
  }
});

test("M09 a writer holding the old descriptor during publication keeps its bytes and blocks the receipt",async t=>{
  let fd;
  const {root,state,c,reserve,read}=await fixture(t,{checkpoint(phase){
    if(phase==="linked")writeFileSync(fd,"external descriptor");
  }});
  fd=fs.openSync(join(root,"main.jsx"),"r+");
  const change=reserve();
  try{await assert.rejects(c.submit(change,"export default 2"),/RECOVERY_REQUIRED/)}
  finally{fs.closeSync(fd)}
  assert.equal(await read(),"export default 2");
  assert.equal(await readFile(join(root,".quil-"+change+".claim","before"),"utf8"),"external descriptor");
  assert.deepEqual(await readdir(join(state,hash(root))),["pending.json"]);
});

// Real stdio client + authenticated studio + owned Vite. Deterministic
// inspection replies isolate transport faults. Browser coverage is separate.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fixture } from "./live-support.mjs";
import { marker } from "../dist/sites.mjs";
import { startLocal } from "../runtime/local.mjs";

test("hybrid negotiation cannot enable cooperative source promotion", async () => {
  await assert.rejects(
    startLocal(".", { hybrid: true, writes: true }),
    /read-only agent/,
  );
});
test(
  "paired hybrid stdio, guarded Vite and studio exchange one mixed batch without source mutation",
  { timeout: 35000 },
  async (t) => {
    const f = await fixture(t);
    const text =
      'import React from "react";import {createRoot} from "react-dom/client";const small=location.pathname==="/compact";createRoot(document.getElementById("root")).render(<main><article style={{width:small?90:180,height:64}}>Private fixture</article></main>)';
    await f.write("main.jsx", text);
    const home = await mkdtemp(join(process.cwd(), ".test-hybrid-home-"));
    t.after(() => rm(home, { force: true, recursive: true }));
    const client = new Client({ name: "hybrid-test", version: "1" });
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: ["runtime/mcp.mjs", f.root, "--hybrid"],
      stderr: "pipe",
      env: { ...process.env, HOME: home },
    });
    t.after(() => client.close());
    const url = new Promise((resolve) =>
      transport.stderr.on("data", (buf) => {
        const match = buf
          .toString()
          .match(/http:\/\/127\.0\.0\.1:\d+\/#quil=\d+\.[a-f0-9]{64}/);
        if (match) resolve(new URL(match[0]));
      }),
    );
    await client.connect(transport);
    const names = (await client.listTools()).tools.map((x) => x.name);
    for (const name of [
      "take_draft",
      "propose_draft",
      "suggest_plan",
      "decline_draft",
    ])
      assert.ok(names.includes("quil." + name));
    for (const name of ["begin_change", "submit_patch", "apply_draft", "hybrid_apply", "persist_reviewed"])
      assert.ok(!names.includes("quil." + name));
    const tool = async (name, args = {}) => {
      const res = await client.callTool({
        name: "quil." + name,
        arguments: args,
      });
      return res.isError
        ? res.content[0].text
        : JSON.parse(res.content[0].text);
    };
    const { origin, hash } = await url;
    let token = hash.split(".").at(-1);
    async function rpc(args, version = "0.12", key = token) {
      const r = await fetch(origin + "/rpc", {
        method: "POST",
        headers: {
          Origin: origin,
          "Content-Type": "application/json",
          Authorization: "Bearer " + key,
          "X-Quil-Version": version,
        },
        body: JSON.stringify(args),
      });
      return r.ok ? r.json() : r.status;
    }
    const paired = await rpc(["pair"]);
    token = paired.token;
    assert.equal(paired.hybrid, "proposal-only-v1");
    assert.equal(paired.hybridApply, "reviewed-apply-v1");
    assert.equal(await rpc(["hybrid_apply","session","{}"],"0.11"),400);
    assert.equal((await rpc(["hybrid_apply","session","{}"])).error.code,"INVALID_INPUT");
    const [{ id }] = (await rpc(["choose"])).value;
    assert.ok((await rpc(["select", id, "npm"])).ok);
    assert.equal((await tool("connect")).hybrid, "proposal-only-v1");
    const reviewed = await rpc(["review", id, "dev"]);
    assert.ok(reviewed.ok, JSON.stringify(reviewed));
    const { grant } = reviewed.value;
    const { session, origin: app } = (await rpc(["launch", id, grant])).value;
    const files = (await tool("get_context")).files;
    const { file, revision } = files.find((x) => x.path === "main.jsx");
    const ref = (tag) => ({
      file,
      revision,
      site: marker(
        { file: "main.jsx", text, revision },
        text.indexOf("<" + tag),
      ),
    });
    const js = await (await fetch(app + "/main.jsx")).text();
    assert.ok(js.includes(ref("article").site));
    const instance = randomUUID(),
      routeInstance = randomUUID(),
      document = randomUUID();
    const request = (input) => ["hybrid", session, JSON.stringify(input)];
    assert.equal(await rpc(request({}), "0.11"), 400);
    assert.equal(await rpc(request({}), "0.12", "bad"), 401);
    assert.equal(
      (await rpc(request({ action: "apply" }))).error.code,
      "INVALID_INPUT",
    );
    const exchange = async (action) => {
      const result = action();
      // Two properties, capture and simulation per property.
      for (let i = 0; i < 4; i++) {
        const q = (await rpc(["inspection", session, "poll"])).value;
        assert.ok(q, "expected inspection " + i + " " + JSON.stringify(q));
        const property = q.layout.property;
        const initial = property === "width" ? 180 : 64;
        const proof = {
          instance,
          document,
          generation: 1,
          epoch: 1,
          layout: 0,
          state: 0,
          routeInstance,
          property,
          compiled: null,
          external: false,
          styles: { inline: true, conflict: false, sheet: null },
          target: ref("article"),
          parent: ref("main"),
          parentCount: 1,
          count: 1,
          index: 0,
          siblings: 1,
          tag: "article",
          current: initial + "px",
          specified: initial + "px",
          activation: null,
          viewport: 900,
          viewportHeight: 600,
          activeStates: [],
          interactionPreview: null,
        };
        const size = { width: 180, height: 64 },
          v = q.layout.value;
        const report = {
          instance,
          tool: "assess_layout_change",
          layout: 0,
          state: 0,
          routeInstance,
          viewport: { width: 900, height: 600 },
          identity: "mounted",
          confidence: "exact",
          parentLayout: "block",
          boxSizing: "content-box",
          box: size,
          parent: { width: 700, height: 400 },
          positioning: "flow",
          constraints: [
            {
              property,
              min: 0,
              max: 500,
              measured: initial,
              basis: "bounded",
              issues: [],
            },
          ],
          proposal: { property, value: v, strategy: "fixed" },
          flex: null,
          alignment: null,
          assessment: {
            issues: [],
            moved: 0,
            measured: v,
            measurement: "simulated",
            appliedCss: v + "px",
          },
          sourceEditable: false,
          coverage: "mounted-only",
        };
        const value =
          q.tool === "command_capture"
            ? proof
            : {
                proof,
                report,
                snapshot: "stable",
                dependencies: [{ file, revision }],
              };
        const ack = await rpc([
          "inspection",
          session,
          JSON.stringify({ request: q.request, value }),
        ]);
        assert.ok(ack.ok, JSON.stringify(ack));
      }
      return result;
    };
    const prepare = await exchange(() =>
      rpc(
        request({
          action: "prepare",
          instance,
          scope: "instance",
          intents: [
            { property: "width", value: 210 },
            { property: "height", value: 72 },
          ],
        }),
      ),
    );
    assert.ok(prepare.ok, JSON.stringify(prepare));
    const { draft, version } = prepare.value;
    assert.equal(prepare.value.phase, "prepared");
    assert.equal((await tool("take_draft")).available, false);
    assert.equal(
      (
        await exchange(() =>
          rpc(request({ action: "share", draft, version, consent: true })),
        )
      ).value.phase,
      "queued",
    );
    const work = await exchange(() => tool("take_draft"));
    assert.equal(work.available, true);
    assert.ok(!JSON.stringify(work).includes("Private fixture"));
    assert.equal((await tool("take_draft")).available, false);
    const reply = {
      request: work.request,
      version,
      edits: work.intents.map((i) => ({
        property: i.property,
        replacement: String(i.value),
        ...i.slots[0],
      })),
    };
    assert.match(
      await tool("propose_draft", { ...reply, path: "other.jsx" }),
      /invalid|unrecognized/i,
    );
    assert.equal(
      (await exchange(() => tool("propose_draft", reply))).status,
      "review-only",
    );
    assert.equal(await tool("propose_draft", reply), "STALE_TARGET");
    const review = await exchange(() =>
      rpc(request({ action: "review", draft, version })),
    );
    assert.equal(review.value.spans.length, 2);
    assert.equal((await tool("disconnect")).connected, false);
    assert.equal(
      (await rpc(request({ action: "review", draft, version }))).error.code,
      "STALE_TARGET",
    );
    assert.equal(await readFile(join(f.root, "main.jsx"), "utf8"), text);
    assert.ok((await rpc(["stop", session])).ok);
  },
);

import { variantSlots } from "../runtime/hybrid.mjs";
import { hash } from "../src/engine/project/disk.ts";

test("conditional appearance spans reject ambiguous, indirect and unowned leaves", () => {
  function slots(
    expression,
    initial = "#112233",
    property = "color",
    value = "#334455",
  ) {
    const text =
      'import {createRoot} from "react-dom/client";createRoot(node).render(<article style={{' +
      expression +
      "}}/>);";
    const source = { file: "main.jsx", text, revision: hash(text) };
    const proof = {
      target: { site: marker(source, text.indexOf("<article")) },
      tag: "article",
      count: 1,
      styles: { inline: true },
    };
    return variantSlots({ source, proof, initial }, property, value);
  }
  assert.deepEqual(
    slots('color:dark?"#123":"#fff"').map((s) => s.replacement),
    ['"#334455"'],
  );
  assert.deepEqual(
    slots("fontSize:large?18:14", "18px", "font-size", "22px").map(
      (s) => s.replacement,
    ),
    ["22"],
  );
  for (const input of [
    'color:dark?"#123":"#112233"',
    'color:dark?"#123":token',
    '...other,color:dark?"#123":"#fff"',
    'color:dark?"#123":"#fff",color:other',
    'all:"unset",color:dark?"#123":"#fff"',
  ])
    assert.deepEqual(slots(input), []);
});

test("Legacy pairing and ordinary studio sessions cannot upgrade to Hybrid Apply",async t=>{
  for(const hybrid of [true,false]){
    const f=await fixture(t);
    const runtime=await startLocal(f.root,{hybrid});
    try{
      const {origin,hash}=new URL(runtime.url);
      const post=(args,key,version="0.12")=>fetch(origin+"/rpc",{
        method:"POST",headers:{Origin:origin,"Content-Type":"application/json",
        Authorization:"Bearer "+key,"X-Quil-Version":version},body:JSON.stringify(args)
      });
      const pair=await post(["pair"],hash.split(".").at(-1),hybrid?"0.11":"0.12");
      assert.equal(pair.status,200);
      const {token,hybridApply}=await pair.json();
      assert.equal(hybridApply,undefined);
      assert.equal((await post(["hybrid_apply","session","{}"],token)).status,400);
    }finally{await runtime.stop()}
  }
});

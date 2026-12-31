import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inventory, extract, allowed } from "../runtime/globals.mjs";
import { componentSession, componentIndex } from "../runtime/components.mjs";
import { hash } from "../src/engine/project/disk.ts";

test("raw spans retain identities, fallback and cyclic aliases remain candidate-only", () => {
  const css =
    "/* 📐 */\r\n:root{--ink:#000;--a:var(--b,var(--ink));--b:var(--a)} .dark{--ink:#fff} .hero{color:var(--a);background:var(--ink);font-family:'var(--ink)'}";
  const data = inventory(extract("app.css", css));
  const tokens = data.filter((x) => x.token);
  assert.deepEqual(
    tokens.map((r) => r.id),
    componentIndex(new Map([["app.css", css]]))
      .rows.filter((r) => r.kind === "token")
      .map((r) => r.id),
  );
  assert.equal(tokens[0].impact.count, 4);
  assert.equal(tokens[0].variants, 2);
  assert.notEqual(tokens[0].id, tokens.at(-1).id);
  assert.equal(tokens[1].format, "");
  assert.equal(tokens[0].line, 2);
});
test("scope collisions, modules, partial coverage, important and registered rules block planning", () => {
  for (const [file, rule] of [
    ["x.css", ":root{--a:#000;--a:#111}"],
    ["x.module.css", ":root{--a:#000}"],
    ["x.css", "@media(min-width:2px){:root{--a:#000}}"],
    ["x.css", ":root{--a:#000!important}"],
    ["x.css", "@theme inline{--a:#000}"],
  ]) {
    const list = inventory(extract(file, rule + "p{color:var(--a)}"));
    assert.ok(list.every((r) => !r.format));
  }
  assert.ok(
    inventory(extract("a.css", ":root{--a:#000}p{color:var(--a)}"), true).every(
      (r) => !r.format,
    ),
  );
});
test("same-unit validation excludes injection and semantic substitutions", () => {
  const [color, size] = inventory(
    extract(
      "x.css",
      ":root{--accent:#000000;--space:1rem} p{color:var(--accent);gap:var(--space)}",
    ),
  );
  assert.ok(allowed(color, "#a499ff"));
  assert.ok(allowed(size, "0.5rem"));
  for (const value of [
    "#fff",
    "#000000",
    "#12345678",
    "#123;display:none",
    "var(--x)",
    "rgb(0 0 0)",
    "url(https://invalid.example)",
    42,
    null,
  ])
    assert.ok(!allowed(color, value));
  for (const value of ["1rem", "-2rem", "2px", "1e9rem", "0", "10001rem"])
    assert.ok(!allowed(size, value));
});
test("JSX static styles and utilities, dynamic spreads and URLs", () => {
  const list = extract(
    "Card.tsx",
    'const a=<div style={{color:"var(--brand)",padding:4,...props,background:"url(secret)"}} className="bg-[#a499ff] md:p-[2rem]" title="private"/>',
  );
  assert.deepEqual(
    list.map((r) => r.value),
    ["var(--brand)", "4", "#a499ff", "2rem"],
  );
  assert.ok(!JSON.stringify(list).match(/private|secret/));
});
test("pagination, stale cursors, group review and dependencies changed outside Studio", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "quil-gl-"));
  t.after(() => rm(root, { force: true, recursive: true }));
  const files = {
    "a.css": ":root{--x:#000}p{color:var(--x)}",
    "b.css": ".dark{--x:#fff}",
    "many.css": "p{margin:2px}".repeat(110),
  };
  for (const [name, text] of Object.entries(files))
    await writeFile(join(root, name), text);
  const changes = {
    refreshedLease: async () => ({
      root,
      projectId: "p",
      authored: Object.keys(files),
      resolve: (p) => ({ revision: hash(files[p]) }),
    }),
  };
  const session = componentSession(),
    call = (input) => session("s", input, changes, () => true);
  const { rows, version } = await call({ op: "globals" });
  assert.equal(rows.length, 100);
  assert.equal(
    (await call({ op: "globals", start: 100, version })).rows.length,
    13,
  );
  assert.equal((await call({op:"globals",limit:1000})).rows.length,113);
  for (const limit of [0, -1, 1001, 10.5, "1000"]) {
    await assert.rejects(call({op:"globals",limit}),/INVALID_INPUT/);
  }
  const edits = rows
    .filter((r) => r.token)
    .map((r) => ({ id: r.id, scope: "token", action: "set", value: "#abc" }));
  const plan = { op: "plan", globals: true, version, edits };
  await assert.rejects(
    call({ ...plan, edits: [edits[0], edits[0]] }),
    /INVALID_INPUT/,
  );
  const result = await call(plan);
  assert.equal(result.files.length, 2);
  files["many.css"] += "p{opacity:.5}";
  await writeFile(join(root, "many.css"), files["many.css"]);
  await assert.rejects(
    call({ op: "globals", start: 100, version }),
    /STALE_REVISION/,
  );
  await assert.rejects(
    call({ op: "commit", token: result.token, confirm: true }),
    /STALE_REVISION/,
  );
  assert.equal(await readFile(join(root, "a.css"), "utf8"), files["a.css"]);
  const next = await call({ op: "globals" });
  assert.notEqual(next.version, version);
  assert.equal(next.total, 114);
  files["b.css"] = "p{";
  await writeFile(join(root, "b.css"), "p{");
  const partial = await call({ op: "globals" });
  assert.equal(partial.issues.length, 1);
  assert.ok(partial.rows.every((r) => !r.format));
});
test("Tailwind config and styled templates never evaluate expressions", () => {
  const config = extract(
    "tailwind.config.ts",
    'export default {theme:{extend:{colors:{brand:{500:"#abcdef"}},spacing:{xl:"4rem"},fontSize:{lg:computeSize()} }},plugins:[runPlugin()]}',
  );
  assert.deepEqual(
    config.map((r) => r.value),
    ["#abcdef", "4rem"],
  );
  assert.ok(inventory(config).every((r) => !r.format));
  const styled = extract(
    "view.tsx",
    'import styled from "styled-components"; const A=styled.div\u0060color:var(--primary);\u0060;const B=styled.span\u0060color:$' +
      "{danger()};\u0060;",
  );
  assert.equal(styled.filter(r=>!r.inference).length,1);
  assert.equal(styled[0].scope,"styled-components · static template");
  assert.equal(styled[1].inference,"unknown");
});
test("10k inventory includes distant sites and bounds the candidate graph", () => {
  const source =
    ":root{--ink:#010101}" +
    Array.from(
      { length: 10000 },
      (_, i) => ".t" + i + "{color:var(--ink)}",
    ).join("");
  const start = performance.now();
  const data = inventory(extract("stress.css", source));
  console.log(
    "10k CSS parse + graph ms",
    Math.round(performance.now() - start),
  );
  assert.equal(data.length, 10001);
  assert.ok(data[0].impact.limited);
  assert.equal(data[0].format, "");
  assert.equal(data[10000].scope, ".t9999");
});

test("registered variables and fallback references are explicit and cycles cannot authorize alias edits",()=>{
  const rows=inventory(extract("app.css",'@property --ink{syntax:"<color>";inherits:false;initial-value:#000}:root{--ink:#111;--main:#222;--loop:var(--loop,var(--main))}p{color:var(--ink,var(--main))}'));
  const ink=rows.find(r=>r.token&&r.name==="--ink");assert.equal(ink.format,"");assert.match(ink.reason,/Registered/);
  assert.equal(rows.find(r=>r.token&&r.name==="--main").impact.fallbacks,2);
  assert.equal(rows.find(r=>r.token&&r.name==="--loop").impact.cyclic,true);
});

test("extraction only replaces explicitly reviewed flat CSS literals, rejects collisions and dynamic/duplicate sites",async()=>{
  const {planExtraction}=await import("../runtime/globals.mjs");const {applySpans}=await import("../runtime/transform.mjs");
  const css=":root{--other:1px}.a{color:#123456}.b{color:#123456}.c{color:#123456}";
  const files=new Map([["app.css",css]]);const rows=inventory(extract("app.css",css).map(r=>({...r,owner:"file",revision:hash(css)})));
  const ids=rows.filter(r=>r.extractable).slice(0,2).map(r=>r.id);const plan=planExtraction({rows},files,{ids,name:"--brand-text"});
  assert.equal(applySpans(css,plan.spans),":root{--other:1px;--brand-text:#123456;}.a{color:var(--brand-text)}.b{color:var(--brand-text)}.c{color:#123456}");
  assert.throws(()=>planExtraction({rows},files,{ids:[ids[0],ids[0]],name:"--brand-text"}),/INVALID_INPUT/);
  assert.throws(()=>planExtraction({rows},files,{ids,name:"--other"}),/AMBIGUOUS_SOURCE/);
  assert.throws(()=>planExtraction({rows},new Map([...files,["other.jsx",'const x="--brand-text"']]),{ids,name:"--brand-text"}),/AMBIGUOUS_SOURCE/);
  assert.throws(()=>planExtraction({rows},files,{ids,name:"--brand;display:none"}),/INVALID_INPUT/);
  assert.throws(()=>planExtraction({rows},new Map([["app.css",css+"/*late*/"]]),{ids,name:"--brand-text"}),/STALE_REVISION/);
});

test("version-bound journal history rejects substituted inverses",async()=>{
  const {replayGlobals}=await import("../runtime/components.mjs");
  const edit={change:"A",meta:{intent:"edit",ticket:"t",inverse:"u",beforeVersion:"v0",afterVersion:"v1"},files:[["a.css","before","after"]]};
  const undo={change:"B",meta:{intent:"undo",ticket:"u",inverse:"r",beforeVersion:"v1",afterVersion:"v0"},files:[["a.css","after","before"]]};
  assert.equal(replayGlobals([edit]).undo.at(-1).ticket,"u");assert.equal(replayGlobals([edit,undo]).redo.at(-1).ticket,"r");
  assert.throws(()=>replayGlobals([edit,{...undo,files:[["a.css","after","wrong"]]}]),/RECOVERY_REQUIRED/);
  assert.throws(()=>replayGlobals([edit,{...undo,meta:{...undo.meta,afterVersion:"wrong"}}]),/RECOVERY_REQUIRED/);
});

test("bounded OKLCH edits preserve notation and reject out-of-range or injected values",()=>{
  const row=inventory(extract("theme.css",":root{--primary:oklch(0.208 0.042 265.755)}p{color:var(--primary)}"))[0];
  assert.equal(row.format,"oklch");assert.ok(allowed(row,"oklch(0.6 0.2 300)"));
  for(const value of ["oklch(2 0.1 50)","oklch(.5 .9 50)","oklch(.5 .1 800)","oklch(.5 .1 50 / 50%)","oklch(.208 .042 265.755)","oklch(.5 .1 50);color:red","#635bff"])assert.equal(allowed(row,value),false,value);
});
test("finite CSS-in-JS and conditional utility values remain read-only candidates",()=>{
  const source='import styled from "styled-components";const brand="#a499ff";const A=styled.div`color:${brand};`;const B=<div style={{width:enabled?"10px":"20px"}} className={enabled?"bg-primary":"bg-secondary"}/>;';
  const rows=inventory(extract("Card.tsx",source));assert.ok(rows.some(r=>r.value==="#a499ff"&&r.inference==="possible"));
  assert.ok(rows.some(r=>r.value==="10px"&&r.inference==="possible"));assert.ok(rows.some(r=>r.value==="20px"&&r.inference==="possible"));
  assert.ok(rows.some(r=>r.refs.includes("--color-primary")&&r.inference==="compiler-candidate"));
  assert.ok(rows.every(r=>!r.format&&!r.extractable));
});

test("malformed status tokens never return private history bytes",async()=>{
  const execute=componentSession(),secret="private exact originals";
  const changes={globalEntries:()=>[],globalOutcome:()=>{throw Error(secret);}};
  for(const token of [undefined,null,"",0,[],{}])await assert.rejects(execute("s",{op:"status",globals:true,token},changes,()=>true),/INVALID_INPUT/);
});

test("named unitless style values have finite property-specific ranges",()=>{
  const rows=inventory(extract("theme.css",":root{--opacity:.5;--font-weight:400;--line-height:1.5;--arbitrary:4}p{opacity:var(--opacity);font-weight:var(--font-weight);line-height:var(--line-height);z-index:var(--arbitrary)}"));
  // Leading-dot unitless source is deliberately outside the typed subset.
  assert.equal(rows.find(r=>r.name==="--opacity").format,"");
  const weight=rows.find(r=>r.name==="--font-weight"),leading=rows.find(r=>r.name==="--line-height");
  assert.ok(allowed(weight,"600"));assert.equal(allowed(weight,"1001"),false);assert.equal(allowed(weight,"600.2"),false);
  assert.ok(allowed(leading,"2"));assert.equal(allowed(leading,"0.2"),false);assert.equal(rows.find(r=>r.name==="--arbitrary").format,"");
});

test("failed durable global group records unchanged status, with no inverse or replay",async t=>{
  const {journal}=await import("../runtime/recovery.mjs");const {mkdir}=await import("node:fs/promises");const {readFileSync}=await import("node:fs");
  const base=await mkdtemp(join(tmpdir(),"quil-global-abort-")),root=join(base,"app"),state=join(base,"state");t.after(()=>rm(base,{recursive:true,force:true}));await mkdir(root);
  const names=["a.css","b.css"],before=new Map(names.map(n=>[n,Buffer.from("a{color:#000}")])),after=new Map(names.map(n=>[n,Buffer.from("a{color:#fff}")]));
  for(const [n,v] of before)await writeFile(join(root,n),v);
  const read=()=>new Map(names.map(n=>[n,readFileSync(join(root,n))]));const ticket=crypto.randomUUID(),change=crypto.randomUUID();
  const meta={ticket,inverse:crypto.randomUUID(),ordinal:1,previous:null,intent:"edit",beforeVersion:hash("one"),afterVersion:hash("two")};
  const log=journal(root,state);
  assert.throws(()=>log.batch(change,before,after,()=>read().get("a.css").equals(before.get("a.css")),read,meta),/Session expired/);
  assert.deepEqual(read(),before);assert.deepEqual(log.globalOutcome(ticket),{state:"unchanged",transaction:change});assert.deepEqual(log.globalEntries(),[]);
  const execute=componentSession(),changes={globalEntries:()=>log.globalEntries(),globalOutcome:id=>log.globalOutcome(id)};
  assert.deepEqual(await execute("s",{op:"commit",globals:true,token:ticket,confirm:true},changes,()=>true),{state:"unchanged",transaction:change});assert.deepEqual(read(),before);
});

test("compiler mapping binds imported globals to exact source, selector, property and bytes", async t=>{
  const {mappedGlobals,directGlobals}=await import("../runtime/vite-global-provenance.mjs");
  const {encode}=await import("@jridgewell/sourcemap-codec");
  const fs=await import("node:fs");
  const {tmpdir}=await import("node:os");
  const {join}=await import("node:path");
  const root=fs.mkdtempSync(join(tmpdir(),"quil-css-map-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const id=join(root,"index.css"), file=join(root,"theme.css"), other=join(root,"other.css");
  const source=":root {\n  --primary: #123456;\n}\n";
  fs.writeFileSync(file,source);fs.writeFileSync(other,source);
  const end=source.split("\n")[1].length-1;
  const mappings=[[[0,0,0,0]],[[2,0,1,2],[end,0,1,end]],[],[]];
  function input(overrides={},generated=source){
    const map={version:3,sources:[file],sourcesContent:[source],names:[],mappings:encode(mappings),...overrides};
    return 'const __vite__css = '+JSON.stringify(generated+'/*# sourceMappingURL=data:application/json;base64,'+Buffer.from(JSON.stringify(map)).toString("base64")+' */')+'\n__vite__updateStyle(__vite__id, __vite__css)';
  }
  const allowed={[file]:"theme"};const proof=mappedGlobals(input(),id,allowed);
  assert.equal(proof.length,1);assert.equal(proof[0].owner,"theme");assert.equal(proof[0].name,"--primary");
  assert.deepEqual(mappedGlobals(input({sources:[other]}),id,allowed),[]);
  assert.deepEqual(mappedGlobals(input({mappings:encode([mappings[0],[[2,0,0,0],[end,0,1,end]]])}),id,allowed),[]);
  assert.deepEqual(mappedGlobals(input({},source.replace("#123456","#abcdef")),id,allowed),[]);
  assert.equal(directGlobals(input(),file,hash(source)),true);
  assert.equal(directGlobals(input({},source.replace("#123456","#abcdef")),file,hash(source)),false);
  fs.writeFileSync(file,source+"/* external */");
  assert.deepEqual(mappedGlobals(input(),id,allowed),[]);
});

test("cross-file extraction pins every source and requires an explicit destination",async()=>{
  const {planExtraction}=await import("../runtime/globals.mjs");
  const {applySpans}=await import("../runtime/transform.mjs");
  const a=":root{--other:1px}.a{color:#123456}",b=".b{color:#123456}.leave{color:#123456}";
  const files=new Map([["a.css",a],["b.css",b]]);
  const rows=inventory([...files].flatMap(([file,text])=>extract(file,text).map(r=>({...r,owner:file,revision:hash(text)}))));
  const ids=rows.filter(r=>r.scope===".a"||r.scope===".b").map(r=>r.id);
  assert.throws(()=>planExtraction({rows},files,{ids,name:"--linked"}),/INVALID_INPUT/);
  assert.throws(()=>planExtraction({rows},files,{ids,name:"--linked",destination:"missing.css"}),/INVALID_INPUT/);
  assert.throws(()=>planExtraction({rows},files,{ids,name:"--linked",destination:"b.css"}),/UNSUPPORTED/);
  const plan=planExtraction({rows},files,{ids,name:"--linked",destination:"a.css"});
  assert.equal(plan.groups.length,2);
  assert.deepEqual(plan.groups.map(g=>applySpans(g.before,g.spans)),[":root{--other:1px;--linked:#123456;}.a{color:var(--linked)}",".b{color:var(--linked)}.leave{color:#123456}"]);
  assert.deepEqual(plan.edits.map(e=>e.owner),["a.css","a.css","b.css"]);
  assert.throws(()=>planExtraction({rows},new Map([["a.css",a],["b.css",b+"/* external */"]]),{ids,name:"--linked",destination:"a.css"}),/STALE_REVISION/);
});

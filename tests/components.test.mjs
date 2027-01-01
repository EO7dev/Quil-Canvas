import test from "node:test";
import assert from "node:assert/strict";
import { componentIndex, componentPatch } from "../runtime/components.mjs";
import { motionKernel } from "../runtime/studio-motion.mjs";
const code = `"use client";
import {ArrowRight as Goal} from "lucide-react";
import {motion,useTransform} from "framer-motion";
import {cva} from "class-variance-authority";
const style=cva("btn",{variants:{variant:{outline:"border",solid:"bg-primary"}},defaultVariants:{variant:"solid"}});
function Button({variant,children}){return <motion.button className={style({variant})} whileHover={{scale:1.1, /* preserve */ x:10}}>{children}</motion.button>}
const vars={up:{opacity:1}};
function App(){const range=useTransform(src,[0,1],[10,20]);return <div><Button variant="outline"><Goal size={24}/></Button><Goal {...props}/><motion.div variants={vars}/></div>}`;
const idx = componentIndex(
  new Map([
    ["app.jsx", code],
    ["style.css", ":root{--ink: #222}.dark{--ink:#aaa}svg{color:var(--ink)}"],
  ]),
  ["ArrowRight", "Check"],
);
function patch(kind, action, key, value, scope = "site", path, at = 0) {
  return componentPatch(idx, {
    id: idx.rows.filter((x) => x.kind === kind)[at].id,
    scope,
    action,
    key,
    value,
    path,
  }).after;
}
test("LC aliases preserve sibling references and reject spreads, unknown exports, invalid sizes and injected keys", () => {
  assert.match(patch("icon", "swap", null, "Check"), /<Check size=\{24\}/);
  assert.match(patch("icon", "set", "size", 32), /<Goal size=\{32\}/);
  assert.throws(() => patch("icon", "set", "size", 20, "site", null, 1));
  for (const [k, v] of [
    ["size", -1],
    ["stroke", "url(foo)"],
    ["onClick", "evil"],
  ])
    assert.throws(() => patch("icon", "set", k, v));
  assert.throws(() => patch("icon", "swap", null, "Unknown"));
});
test("CVA verified consumer, axis and token scope", () => {
  assert.match(
    patch("component", "choice", "variant", "solid"),
    /Button variant=\{"solid"\}/,
  );
  assert.throws(() => patch("component", "choice", "variant", "bad"));
  assert.match(
    patch("cva", "classes", null, "border-2", "variant", [
      "variant",
      "outline",
    ]),
    /outline:"border-2"/,
  );
  assert.equal(
    patch("token", "set", null, "#123", "token"),
    ":root{--ink: #123}.dark{--ink:#aaa}svg{color:var(--ink)}",
  );
  assert.throws(() => patch("token", "set", null, "#aaa"));
});
test("Motion preserves siblings, edits definitions, maps and converts client elements", () => {
  assert.match(
    patch("motion", "channel", "whileHover", 1.25, "site", ["scale"]),
    /scale:1.25, .*preserve.* x:10/,
  );
  assert.match(
    patch("variants", "channel", null, 0, "definition", ["up", "opacity"]),
    /up:\{opacity:0/,
  );
  assert.match(
    patch(
      "driver",
      "range",
      null,
      [
        [0, 2],
        [1, 4],
      ],
      "definition",
    ),
    /src,\[0,2\],\[1,4\]/,
  );
  assert.match(
    patch("element", "recipe", null, "fade"),
    /<motion.div initial=.*<\/motion.div>/,
  );
  assert.throws(() => patch("motion", "set", "animate", { onComplete: 1 }));
});
test("FM negative time, spring regimes, map direction, dependency cycles and projection", () => {
  const k = motionKernel();
  assert.equal(k.map(0.25, [1, 0], [0, 12]), 9);
  assert.throws(() => k.map(2, [0, 1, 0], [2, 3, 4]));
  assert.throws(() =>
    k.schedule([
      { id: "a", after: "b" },
      { id: "b", after: "a" },
    ]),
  );
  assert.equal(
    k.schedule([
      { id: "a", duration: 20, repeat: 1 },
      { id: "b", after: "a", offset: -5, duration: 50 },
    ])[1].end,
    85,
  );
  for (const damping of [10, 20, 50])
    assert.ok(Math.abs(k.spring(0, 1, 6000, { damping }) - 1) < 0.001);
  assert.throws(() => k.transition({ times: [0, 0.8, 0.5, 1] }));
  assert.throws(() => k.project({ x: 0, y: 0, width: 0, height: 2 }, {}));
  assert.deepEqual(
    k.keyframes([0, 1], [0, 1], {
      action: "insert",
      index: 1,
      time: 0.3,
      value: 0.5,
      channel: "opacity",
    }).frames,
    [0, 0.5, 1],
  );
});
test("re-exports, shadowed bindings, transitive token use, cycles and mapped rows", () => {
  const idx = componentIndex(
    new Map([
      ["barrel.ts", 'export {ArrowRight as Arrow} from "lucide-react"'],
      [
        "app.tsx",
        'import {Arrow} from "./barrel"; function A(){return <Arrow/>}function B(Arrow){return <Arrow/>} const rows=data.map(x=><Arrow key={x}/>);',
      ],
      ["theme.css", ":root{--brand:#123;--primary:var(--brand)}"],
      ["extra.css", "button{color:var(--primary)}"],
    ]),
    ["ArrowRight"],
  );
  const [a, b, c] = idx.rows.filter((x) => x.props);
  assert.equal(a.icon, "ArrowRight");
  assert.equal(b.kind, "component");
  assert.equal(c.many, true);
  assert.throws(() =>
    componentPatch(idx, {
      id: c.id,
      action: "set",
      key: "size",
      value: 8,
      scope: "site",
    }),
  );
  assert.ok(
    idx.rows.find((x) => x.name === "--brand").consumers.includes("extra.css"),
  );
});
test("add and remove motion channels safely, reject comments and uncontrolled inputs", () => {
  assert.match(
    patch("motion", "add", "whileHover", 0.6, "site", ["opacity"]),
    /"opacity":0.6/,
  );
  assert.throws(() =>
    patch("motion", "remove", "whileHover", undefined, "site", ["scale"]),
  );
  const k = motionKernel();
  assert.deepEqual(
    k
      .simulate({ scale: 1 }, { scale: 1.1 }, { duration: 0.08 })
      .frames.map((x) => x.transform),
    ["scale(1)", "scale(1.1)"],
  );
  assert.throws(() => k.simulate({ scale: 1 }, { opacity: 0.1 }));
  assert.throws(() => k.simulate({ x: 1 }, { x: [0, 1] }, { type: "spring" }));
});
test("read-only aliases, shadowing, empty or adjacent unsupported sources and repeated constructs", () => {
  const src = `import {motion} from "motion/react";import * as Icons from "lucide-react";
 function Entry({motion}){return <motion.div/>}
 function B(){return <div><Icons.Check size={size}/><Icons.Check/><motion.div animate={getTarget()}/></div>}`;
  const graph = componentIndex(new Map([["x.tsx", src]]), ["Check", "Circle"]);
  assert.equal(graph.rows.filter((r) => r.kind === "motion").length, 1);
  const [dyn, stat] = graph.rows.filter((r) => r.kind === "icon");
  assert.throws(() =>
    componentPatch(graph, {
      id: dyn.id,
      action: "set",
      scope: "site",
      key: "size",
      value: 20,
    }),
  );
  assert.match(
    componentPatch(graph, {
      id: stat.id,
      scope: "site",
      action: "swap",
      value: "Circle",
    }).after,
    /<Icons.Circle\/>/,
  );
  const motion = graph.rows.find((r) => r.kind === "motion");
  assert.throws(() =>
    componentPatch(graph, {
      id: motion.id,
      scope: "site",
      action: "set",
      key: "animate",
      value: { x: 1 },
    }),
  );
  const broken = componentIndex(
    new Map([
      ["x.tsx", src],
      ["b.tsx", "const ="],
    ]),
    ["Check", "Circle"],
  );
  assert.throws(() =>
    componentPatch(broken, {
      id: stat.id,
      scope: "site",
      action: "swap",
      value: "Circle",
    }),
  );
});
test("hook dependency graph binds lexical useScroll → useTransform → useSpring → element", () => {
  const graph = componentIndex(
    new Map([
      [
        "x.tsx",
        `import {motion,useScroll,useSpring,useTransform} from "motion/react";
 function App(){const {scrollYProgress}=useScroll();const x=useTransform(scrollYProgress,[0,1],[0,90]);const eased=useSpring(x,{mass:2});return <motion.div style={{x:eased}}/>}`,
      ],
    ]),
  );
  const [scroll, map, spring, div] = graph.rows;
  assert.deepEqual(map.dependencies, [scroll.id]);
  assert.deepEqual(spring.dependencies, [map.id]);
  assert.deepEqual(div.dependencies, [spring.id]);
  assert.throws(() =>
    componentPatch(graph, {
      scope: "definition",
      action: "set",
      id: spring.id,
      value: { mass: 0 },
    }),
  );
});
test("plan authority expires, cancellation consumes a ticket and lost save acknowledgement never repeats", async (t) => {
  const { componentSession } = await import("../runtime/components.mjs");
  const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { hash } = await import("../src/engine/project/disk.ts");
  const root = await mkdtemp(join(tmpdir(), "quil-plan-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  let text =
      'import {motion} from "framer-motion"; const item=<motion.button whileHover={{scale:1.04}} data-secret="do not send"/>',
    time = 0,
    attempts = 0,
    receipt;
  await writeFile(join(root, "view.jsx"), text);
  const changes = {
    refreshedLease: async () => ({
      root,
      projectId: "project",
      authored: ["view.jsx"],
      resolve: () => ({ revision: hash(text) }),
    }),
    begin: () => ({ change: crypto.randomUUID() }),
    submit: async (change, next, guard) => {
      attempts++;
      (await guard())();
      receipt = { outcome: "saved", before: hash(text), after: hash(next) };
      text = next;
      throw Error("lost reply");
    },
    outcome: async () => receipt,
  };
  let notifications=0;
  const request = componentSession(() => time),
    call = (q, s = "one") => request(s, q, changes, () => true, async files=>{
      notifications++;
      assert.deepEqual(files,[{path:"view.jsx",revision:hash(text)}]);
      // Compiler notification cannot convert known persistence to a failure.
      return false;
    });
  const view = await call({ op: "scan" });
  assert.ok(!JSON.stringify(view).includes("do not send"));
  const plan = () =>
    call({
      op: "plan",
      version: view.version,
      edit: {
        scope: "site",
        id: view.rows[0].id,
        action: "channel",
        key: "whileHover",
        path: ["scale"],
        value: 1.15,
      },
    });
  const commit = ({ token }) => call({ op: "commit", token, confirm: true });
  const first = await plan();
  time = 61000;
  await assert.rejects(commit(first), /STALE_REVISION/);
  const second = await plan();
  await call({ op: "cancel", token: second.token });
  await assert.rejects(commit(second));
  const third = await plan();
  await assert.rejects(
    call({ op: "commit", token: third.token, confirm: false }),
  );
  const done = await commit(third);
  assert.equal(done.state, "saved");
  assert.equal(done.render, "unverified");
  assert.deepEqual(await commit(third), done);
  assert.equal(attempts, 1);
  assert.equal(notifications,1);
  assert.equal(done.refreshRequired,true);
  await assert.rejects(call({ op: "status", token: third.token }, "two"));
});
test("layout and presence pair by logical key, reject cross-role or ambiguous snapshots, order overlapping tracks", () => {
  const k = motionKernel();
  const snapshot = {
    session: "s",
    route: "/",
    role: "user",
    group: "hero",
    revision: "a",
    viewport: "390",
    data: "cache",
    verified: true,
    nodes: [{ key: "hero", x: 5, y: 4, width: 40, height: 50 }, { key: "old" }],
  };
  const end = {
    ...snapshot,
    nodes: [{ key: "new" }, { key: "hero", x: 0, y: 0, width: 20, height: 50 }],
  };
  const effects = k.between(snapshot, end);
  assert.deepEqual(
    effects.map((x) => x.kind),
    ["enter", "layout", "exit"],
  );
  assert.match(effects[1].simulation.frames[0].transform, /scaleX\(2\)/);
  assert.equal(effects[2].requiresRetainedTarget, true);
  assert.throws(() => k.between(snapshot, { ...end, role: "admin" }));
  assert.throws(() =>
    k.between(snapshot, { ...end, nodes: [{ key: "x" }, { key: "x" }] }),
  );
  const rows = k.sequence([
    {
      id: "a",
      from: { opacity: 0 },
      to: { opacity: 1 },
      transition: { duration: 0.2 },
    },
    { id: "b", after: "a", offset: -50, from: { x: 0 }, to: { x: 10 } },
  ]);
  assert.equal(rows[1].simulation.offsetMs, 150);
});

test("trace prop forwarding, imported constants, templates, branches, hooks and cycles without executing application code", () => {
  const graph = componentIndex(
    new Map([
      [
        "values.ts",
        "export const dims={small:12,large:20};export const double=(x:number)=>x*2;",
      ],
      [
        "glyph.tsx",
        'import {Check} from "lucide-react";import {dims,double} from "./values"; export function Glyph({size}){return <Check size={double(dims[size])} className={`glyph-${size}`} /> }',
      ],
      [
        "main.tsx",
        'import {Glyph} from "./glyph";import {Check} from "lucide-react";const pair=pair;function Main(){const [on]=useState(false);return <div><Glyph size="small"/><Check size={on?20:40} color={pair} stroke={danger()}/></div>}',
      ],
    ]),
    ["Check"],
  );
  const [forwarded, branch] = graph.rows.filter((x) => x.kind === "icon");
  assert.equal(forwarded.traces.size.value, 24);
  assert.equal(forwarded.traces.className.value, "glyph-small");
  assert.deepEqual(branch.traces.size.alternatives, [20, 40]);
  assert.ok(branch.traces.stroke.reasons.includes("RUNTIME_CALL"));
  assert.ok(branch.traces.color.reasons.includes("CYCLE"));
  assert.throws(() =>
    componentPatch(graph, {
      id: forwarded.id,
      scope: "site",
      action: "set",
      key: "size",
      value: 8,
    }),
  );
});
test("group commit compensates a second-file failure, preserves a concurrent replacement and prevents stale writes", async (t) => {
  const { commit } = await import("../runtime/file-group.mjs");
  const fs = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const dir = fs.mkdtempSync(join(tmpdir(), "quil-group-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const files = ["a.jsx", "b.css"],
    path = (k) => join(dir, k);
  const before = new Map(files.map((k) => [k, Buffer.from("old")])),
    after = new Map(files.map((k) => [k, Buffer.from("new")]));
  const read = () => new Map(files.map((k) => [k, fs.readFileSync(path(k))]));
  for (const [k, v] of before) fs.writeFileSync(path(k), v);
  let n = 0;
  assert.throws(
    () => commit(dir, before, after, () => ++n !== 3, read),
    /Session expired/,
  );
  assert.deepEqual(read(), before);
  n = 0;
  assert.throws(
    () =>
      commit(
        dir,
        before,
        after,
        () => {
          if (++n === 3) fs.writeFileSync(path("b.css"), "external");
          return true;
        },
        read,
      ),
    /Source changed/,
  );
  assert.equal(read().get("a.jsx").toString(), "old");
  assert.equal(read().get("b.css").toString(), "external");
  assert.throws(
    () => commit(dir, before, after, () => true, read),
    /Stale source/,
  );
});

test("dead writer after first rename recovers the whole group and refuses third-party revisions", async (t) => {
  const fs = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { spawnSync } = await import("node:child_process");
  const { journal } = await import("../runtime/recovery.mjs");
  const base = fs.mkdtempSync(join(tmpdir(), "quil-recover-"));
  t.after(() => fs.rmSync(base, { recursive: true, force: true }));
  const root = join(base, "app"),
    state = join(base, "state");
  fs.mkdirSync(root);
  const path = (p) => join(root, p);
  const files = ["a.jsx", "b.css"];
  for (const f of files) fs.writeFileSync(path(f), "old");
  const crash = () => {
    const child = spawnSync(process.execPath, [
      "--input-type=module",
      "-e",
      `
      import {journal} from "./runtime/recovery.mjs";
      import {join} from "node:path";import {readFileSync} from "node:fs";
      const root=${JSON.stringify(root)},files=["a.jsx","b.css"];
      const read=()=>new Map(files.map(k=>[k,readFileSync(join(root,k))]));
      const next=new Map(files.map(k=>[k,Buffer.from("new")]));
      journal(root,${JSON.stringify(state)}).batch(crypto.randomUUID(),read(),next,()=>{
        if(read().get("a.jsx").toString()==="new")process.exit(77);
        return true
      },read)
    `,
    ]);
    assert.equal(child.status, 77, child.stderr.toString());
    assert.equal(fs.readFileSync(path("a.jsx"), "utf8"), "new");
    assert.equal(fs.readFileSync(path("b.css"), "utf8"), "old");
  };
  crash();
  const log = journal(root, state);
  assert.equal(log.recover(true).outcome, "unchanged");
  assert.equal(fs.readFileSync(path("a.jsx"), "utf8"), "old");
  assert.equal(log.busy(), false);
  crash();
  fs.writeFileSync(path("b.css"), "external");
  assert.throws(() => log.recover(), /RECOVERY_REQUIRED/);
  assert.equal(fs.readFileSync(path("b.css"), "utf8"), "external");
  assert.equal(log.busy(), true);
});

test("group publication never overwrites an external save arriving at capture or install", async t=>{
  const fs=await import("node:fs");
  const {tmpdir}=await import("node:os");
  const {join}=await import("node:path");
  const {spawnSync}=await import("node:child_process");
  const root=fs.mkdtempSync(join(tmpdir(),"quil-group-race-"));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  for(const race of ["capture","install"]){
    const dir=join(root,race);fs.mkdirSync(dir);
    const result=spawnSync(process.execPath,["--input-type=module","-e",`
      import fs from "node:fs";import {syncBuiltinESMExports} from "node:module";
      import assert from "node:assert/strict";import {join} from "node:path";
      import {commit} from "./runtime/file-group.mjs";
      const dir=${JSON.stringify(dir)},race=${JSON.stringify(race)},file=join(dir,"a.css");
      fs.writeFileSync(file,"original");
      const rename=fs.renameSync,link=fs.linkSync;
      let fired=false;
      fs.renameSync=(a,b)=>{if(!fired&&race==="capture"&&a===file){fired=true;fs.writeFileSync(file,"external");}return rename(a,b)};
      fs.linkSync=(a,b)=>{if(!fired&&race==="install"&&b===file&&a.endsWith("candidate")){fired=true;fs.writeFileSync(file,"external",{flag:"wx"});}return link(a,b)};
      syncBuiltinESMExports();
      const read=()=>new Map([["a.css",fs.readFileSync(file)]]);
      assert.throws(()=>commit(dir,new Map([["a.css",Buffer.from("original")]]),new Map([["a.css",Buffer.from("candidate")]]),()=>true,read),race==="capture"?/Source changed/:/Rollback conflict/);
      assert.equal(fired,true);assert.equal(fs.readFileSync(file,"utf8"),"external");
      if(race==="install"){
        const [folder]=fs.readdirSync(dir).filter(n=>n.startsWith(".quil-group-"));
        assert.equal(fs.readFileSync(join(dir,folder,"prior"),"utf8"),"original");
      }
    `],{encoding:"utf8"});
    assert.equal(result.status,0,result.stderr);
  }
});

test("group journal recovers dead writer between capture and install and after exclusive link",async t=>{
  const fs=await import("node:fs");const {tmpdir}=await import("node:os");const {join}=await import("node:path");
  const {spawnSync}=await import("node:child_process");const {journal}=await import("../runtime/recovery.mjs");
  const base=fs.mkdtempSync(join(tmpdir(),"quil-group-claim-"));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  for(const phase of ["capture","linked","uncertain"]){
    const root=join(base,phase),state=join(base,phase+"-state");fs.mkdirSync(root);
    for(const p of ["a.css","b.css"])fs.writeFileSync(join(root,p),"old");
    const child=spawnSync(process.execPath,["--input-type=module","-e",`
      import fs from "node:fs";import {syncBuiltinESMExports} from "node:module";import {join} from "node:path";import {journal} from "./runtime/recovery.mjs";
      const root=${JSON.stringify(root)},state=${JSON.stringify(state)},phase=${JSON.stringify(phase)},file=join(root,"a.css");
      const read=()=>new Map(["a.css","b.css"].map(p=>[p,fs.readFileSync(join(root,p))]));
      const rename=fs.renameSync,link=fs.linkSync;
      fs.renameSync=(a,b)=>{const r=rename(a,b);if(phase==="capture"&&a===file&&b.endsWith("/prior"))process.exit(77);return r};
      fs.linkSync=(a,b)=>{if(b===file&&a.endsWith("/candidate")&&phase==="uncertain")process.exit(77);const r=link(a,b);if(b===file&&a.endsWith("/candidate")&&phase==="linked")process.exit(77);return r};
      syncBuiltinESMExports();
      journal(root,state).batch(crypto.randomUUID(),read(),new Map(["a.css","b.css"].map(p=>[p,Buffer.from("new")])),()=>true,read);
    `],{encoding:"utf8"});
    assert.equal(child.status,77,child.stderr);
    const log=journal(root,state);
    if(phase==="uncertain"){
      assert.throws(()=>log.recover(),/RECOVERY_REQUIRED/);
      assert.equal(fs.existsSync(join(root,"a.css")),false);
      const claim=fs.readdirSync(root).find(p=>p.startsWith(".quil-group-"));
      assert.equal(fs.readFileSync(join(root,claim,"prior"),"utf8"),"old");
      assert.equal(log.busy(),true);
    }else{
      assert.equal(log.recover().outcome,"unchanged");
      for(const p of ["a.css","b.css"])assert.equal(fs.readFileSync(join(root,p),"utf8"),"old");
      assert.equal(log.busy(),false);
      assert.equal(fs.readdirSync(root).some(p=>p.startsWith(".quil-group-")),false);
    }
  }
});

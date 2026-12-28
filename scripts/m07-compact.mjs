// Run from the Quil-Canvas root with the same build and dependencies as M07.
// node scripts/m07-compact.mjs [--plan] [--rotation=0] [--only=1,2,3]
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const local = file => import(pathToFileURL(resolve(file)));
const { SIZE_PROPERTIES, LEGACY_SIZE_PROPERTIES } = await local("src/engine/commands/spacing.mjs");
const { appearance } = await local("src/engine/commands/appearance.mjs");
const {values} = parseArgs({options:{
  plan:{type:"boolean"}, rotation:{type:"string", default:"0"}, only:{type:"string"},
}});
const rotation = Number(values.rotation);
assert.ok(/^\d+$/.test(values.rotation) && rotation >= 0 && rotation < 81, "rotation must be 0..80");
const targets = ["vite","pages","app","pages-turbo","app-turbo",
  "pages-config-webpack","app-config-webpack","pages-config-turbo","app-config-turbo"];
const widths = [390,768,1440];
const scopes = ["instance","global","module"];
const refusal = "wrapped text alignment is refused without writes";
const properties = [...SIZE_PROPERTIES,...appearance.commandProperties];
assert.equal(new Set(properties).size,31,"M07 changed. Review the compact plan.");
assert.equal(LEGACY_SIZE_PROPERTIES.length,4);

// Each slot maps to an original case, including the historically sensitive
// Pages color, App alignment and CSS Module alignment paths. Keep most
// fixtures on Vite in rotation zero to minimize native compiler startups.
const pins = new Map([
  ["background-color",["pages-turbo",390,"instance"]],
  ["align-items",["app-turbo",768,"global"]],
  ["align-self",["app-config-turbo",768,"module"]],
  ["text",["pages",1440,"global"]],
  ["width",["app",390,"module"]],
  ["gap",["pages-config-webpack",1440,"instance"]],
  ["font-weight",["app-config-webpack",768,"module"]],
]);
const base = properties.map((p,i)=>[...(pins.get(p) ??
  ["vite",widths[Math.floor(i/3)%3],scopes[i%3]]),p]);
for (const [i,p] of LEGACY_SIZE_PROPERTIES.entries())
  base.push([i===0?"pages-config-turbo":"vite",widths[i%3],"page",p]);
for (const [i,s] of scopes.entries()) base.push(["vite",widths[i],s,refusal]);

function plan(n) {
  const rows = base.map(([fw,w,s,p])=>[
    targets[(targets.indexOf(fw)+n%9)%9],
    widths[(widths.indexOf(w)+Math.floor(n/9)%3)%3],
    s==="page"||p===refusal?s:scopes[(scopes.indexOf(s)+Math.floor(n/27))%3],p,
  ]);
  assert.equal(new Set(rows.map(r=>r.join(" / "))).size,38);
  assert.equal(new Set(rows.map(r=>r[0])).size,9);
  assert.equal(new Set(rows.map(r=>r[1]+"/"+r[2])).size,12);
  return rows;
}
// Verify the union using names only. Never execute more than one rotation.
const union = new Set();
for (let n=0;n<81;n++) for (const row of plan(n)) union.add(row.join(" / "));
assert.equal(union.size,2700);
const rows = plan(rotation);
const ids = values.only===undefined?rows.map((_,i)=>i+1):values.only.split(",").map(Number);
assert.ok(ids.length && ids.every(i=>Number.isInteger(i)&&i>=1&&i<=rows.length)
  && new Set(ids).size===ids.length, "only requires distinct case numbers 1..38");
const failed=[];
const start=Date.now();
for (const id of ids) {
  const [fw,width,scope,property]=rows[id-1];
  const name=rows[id-1].join(" / ");
  console.log("CASE",id,name);
  if (values.plan) continue;
  // Exact match plus positive TAP evidence prevents a renamed or empty
  // selection from silently passing. No retry, mocked app or weaker check.
  assert.match(property,/^[a-z -]+$/);
  const result=spawnSync(process.execPath,["--test","--test-reporter=tap",
    "--test-name-pattern=^"+name+"$","tests/m07-matrix.mjs"],{
    encoding:"utf8",timeout:330000,env:{...process.env,
      QUIL_MATRIX_FRAMEWORK:fw,QUIL_MATRIX_PROFILE:scope,QUIL_MATRIX_WIDTH:String(width)},
  });
  if(result.error)throw result.error;
  const lines=result.stdout.split(/\r?\n/);
  if(result.status!==0 || !lines.includes("ok 1 - "+name) ||
      !lines.includes("# tests 1") || !lines.includes("# pass 1")) {
    failed.push(id);
    console.error("FAIL",id,result.stdout,result.stderr);
  } else console.log("PASS",id,lines.find(line=>line.startsWith("# duration_ms")));
}
if(!values.plan) {
  console.log(JSON.stringify({rotation,cases:ids.length,passed:ids.length-failed.length,
    failed,seconds:(Date.now()-start)/1000}));
  if(failed.length) process.exitCode=1;
}
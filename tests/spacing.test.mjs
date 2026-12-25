import { test } from "node:test";
import assert from "node:assert/strict";
import { spacingEdits,cssKey,SIZE_PROPERTIES } from "../src/engine/commands/spacing.mjs";
import { commandRequestSchema, commandResultSchema } from "../src/engine/commands/protocol.mjs";
const d=(key,raw,unsafe=false)=>({key,raw,unsafe});
const edits=(p,decls,v)=>spacingEdits(p,decls,v)?.map(e=>[e.declaration.key,e.css,e.changed]);
test("M07c resolves physical slots within existing shorthands and independent authored axes",()=>{
  assert.deepEqual(edits("padding-inline",[d("padding","8px 12px")],20),[["padding","8px 20px 8px 20px",true]]);
  assert.deepEqual(edits("padding-top",[d("padding","8px 12px 16px")],10),[["padding","10px 12px 16px 12px",true]]);
  assert.deepEqual(edits("padding-left",[d("padding","4px 8px 12px 16px")],20),[["padding","4px 8px 12px 20px",true]]);
  assert.deepEqual(edits("padding-block",[d("padding-top","8px"),d("padding-bottom","8px"),d("color","red")],12),[["padding-top","12px",true],["padding-bottom","12px",true]]);
  assert.deepEqual(edits("padding-right",[d("padding-inline","8px 12px")],16),[["padding-inline","8px 16px",true]]);
  assert.deepEqual(edits("row-gap",[d("gap","8px 12px")],10),[["gap","10px 12px",true]]);
  assert.deepEqual(edits("gap",[d("row-gap","8px"),d("column-gap","8px")],12),[["row-gap","12px",true],["column-gap","12px",true]]);
  assert.deepEqual(edits("gap",[d("gap","0")],0),[["gap","0px",false]]);
  assert.equal(cssKey("paddingInline"),"padding-inline");
});
test("M07c refuses missing ownership, overlap, aliases, unknown rules, unsafe CSS and malformed numbers",()=>{
  const cases=[
    [d("padding","8px"),d("padding-top","8px")],
    [d("padding-block","8px"),d("padding-top","8px")],
    [d("padding-top","8px"),d("padding-top","8px")],
    [d("padding-inline-start","8px"),d("padding","8px")],
    [d("padding-left","8px")],
    [d("all","unset"),d("padding","8px")],
    [d("padding","8px",true)],
    [d("padding","calc(8px + 1px)")],
    [d("padding","8%")],
    [d("padding","var(--space)")],
    [d("padding","8.5px")],
    [d("padding","8px /* hidden */")],
    [d("padding","-8px")],
    [d("padding","10001px")],
    [d("padding","8px 8px 8px 8px 8px")],
    [],
  ];
  for(const decls of cases)assert.equal(spacingEdits("padding-block",decls,12),null,JSON.stringify(decls));
  assert.equal(spacingEdits("gap",[d("gap","8px"),d("grid-gap","8px")],12),null);
  assert.equal(spacingEdits("row-gap",[d("gap","8px"),d("row-gap","8px")],12),null);
  assert.equal(spacingEdits("gap",[d("column-gap","8px")],12),null);
  for(const value of [-1,10001,NaN,Infinity,1.5,"12",null])assert.equal(spacingEdits("row-gap",[d("gap","8px")],value),null);
  assert.equal(spacingEdits("padding-inline;all",[d("padding","8px")],12),null);
});
test("M07c only approved intent properties enter the command protocol",()=>{
  const instance=crypto.randomUUID(),context={kind:"base"};
  for(const property of SIZE_PROPERTIES)assert.ok(commandRequestSchema.safeParse({action:"capabilities",instance,context,property}).success);
  for(const property of ["margin","paddingInline","gap;display:none","__proto__","padding-inline-start"])assert.equal(commandRequestSchema.safeParse({action:"capabilities",instance,context,property}).success,false);
  const file=crypto.randomUUID(),command=crypto.randomUUID(),receipt={project:crypto.randomUUID(),command,transaction:crypto.randomUUID(),intent:"edit",before:{file,revision:"a".repeat(64)},after:{file,revision:"b".repeat(64)}};
  const check={file,revision:receipt.after.revision,site:crypto.randomUUID(),external:false,tag:"main",context,property:"gap",value:12};
  const result={state:"verified",command,property:"gap",receipt,check,verification:"matched",history:{undo:1,redo:0,undoProperty:"gap"}};
  assert.equal(commandResultSchema.safeParse(result).success,false);
  assert.equal(commandResultSchema.safeParse({...result,check:{...check,gapOwner:{kind:"flex",children:2}}}).success,true);
  assert.equal(commandResultSchema.safeParse({...result,check:{...check,gapOwner:{kind:"block",children:2}}}).success,false);
});

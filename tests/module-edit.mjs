import { test } from "node:test";
import assert from "node:assert/strict";
import { modulePatch } from "../runtime/module-edit.mjs";
import {sizingIntent} from "../runtime/sizing.mjs";
import { locate } from "../runtime/visual.mjs";
import { marker } from "../dist/sites.mjs";
import { hash } from "../src/engine/project/disk.ts";

const text =
  'import s from "./button.module.css"; export default () => <button className={s.action}/>';
const owner = { file: "src/Panel.tsx", text, revision: hash(text) };
const path = locate(owner, marker(owner, text.indexOf("<button")));
function patch(
  css,
  context = { kind: "base" },
  file = "src/button.module.css",
) {
  return modulePatch(owner, path, { file, text: css }, "padding", context, 18);
}
const media = { kind: "media", edge: "max", px: 720 };
test("base, hover and existing breakpoint replacements preserve unrelated bytes", () => {
  const css =
    "\uFEFF.action {padding: 6px; color: red}\r\n.action:hover { padding: 8px }\r\n@media(max-width: 720px){.action{padding:4px}}";
  for (const [context, old] of [
    [{ kind: "base" }, "6px"],
    [{ kind: "hover" }, "8px"],
    [media, "4px"],
  ]) {
    assert.equal(patch(css, context), css.replace(old, "18px"));
  }
});
test("reject ambiguous selectors, wrong sheet, conflicting overrides and unsafe declarations", () => {
  const blocked = (e) => e.fault?.code === "AMBIGUOUS_SOURCE";
  for (const css of [
    ".action {padding: var(--space)}",
    ".action {padding:1px!important}",
    ".action {padding:1px;padding:2px}",
    ".action {padding-inline-start:5px}",
    ".action {composes:other}",
    ".action {all:initial}",
    ".action,.other {padding:7px}",
    ".action {color:red} .action {padding:8px}",
    ".action {color:red} @supports(display:grid){.action{padding:3px}}",
    ".action {color:red} @media (max-width:740px){.action:hover{padding:5px}}",
    "@media(max-width:600px){.action{padding:10px}} .action {color:red}",
  ])
    assert.throws(() => patch(css), blocked, css);
  assert.throws(
    () =>
      patch(".action {color:red}", { kind: "base" }, "src/other.module.css"),
    blocked,
  );
  assert.throws(
    () =>
      patch(
        ".action {color:red} @media(max-width:600px){.action{padding:10px}}",
        media,
      ),
    blocked,
  );
});

test("explicit responsive CSS Module edits preserve authored units and unrelated rules",()=>{
  const css=".action {width:50%; color:red}";
  const write=(strategy,value)=>modulePatch(owner,path,{file:"src/button.module.css",text:css},"width",{kind:"base"},value,undefined,sizingIntent("width",value,strategy));
  assert.equal(write("relative",60),css.replace("50%","60%"));
  assert.equal(write("fill"),css.replace("50%","100%"));
  assert.equal(write("hug"),css.replace("50%","fit-content"));
  assert.equal(write("auto"),css.replace("50%","auto"));
  assert.throws(()=>write(undefined,120),e=>e.fault?.code==="AMBIGUOUS_SOURCE");
  assert.equal(write("fixed",120),css.replace("50%","120px"));
});

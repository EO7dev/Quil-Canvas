import test from "node:test";
import assert from "node:assert/strict";
import postcss from "postcss";
import { markNextCss, markerProperty } from "../runtime/next-css.mjs";

test("Next CSS proof is a disposable per-rule and per-revision token", () => {
  const source = ".card { width: 120px; color: #112233; }\n.other { width: 120px; }";
  const first = markNextCss(source), second = markNextCss(source);
  assert.ok(first && second);
  assert.deepEqual(first.entries.map(e => e.local), ["card","other"]);
  assert.equal(new Set([...first.entries,...second.entries].map(e=>e.token)).size,4);
  const tree = postcss.parse(first.code);
  tree.walkDecls(markerProperty, d=>d.remove());
  assert.equal(tree.toString(),source);
  assert.deepEqual(first.entries[0].declarations, [["width","120px",false],["color","#112233",false]]);
});
test("Next CSS proof refuses compound, duplicate, conditional, composition and reserved declarations", () => {
  for (const source of [
    ".card:hover { width: 120px; }", ".card, .other { width:120px; }",
    ".card{width:120px}.card{width:130px}", "@media (min-width: 400px){.card{width:120px}}",
    ".card{composes:other; width:120px}", ".card{all:unset}",
    ".card{"+markerProperty+": counterfeit; width:120px}", ".card{width:120px",
  ]) assert.equal(markNextCss(source),null,source);
});
test("conditional module siblings never lend proof to the affected class",()=>{
  for(const extra of [".link:hover{width:44px}","@media (min-width: 600px){.link{width:44px}}"]){
    const source=".card{width:10px}.link{width:22px}"+extra;
    const marked=markNextCss(source);
    assert.deepEqual(marked.entries.map(e=>e.local),["card"]);
    assert.ok(marked.code.endsWith(extra));
    assert.equal(markNextCss(".link{width:22px}"+extra),null);
  }
  assert.equal(markNextCss(".card{width:10px}.other:hover .card{width:50px}"),null);
});

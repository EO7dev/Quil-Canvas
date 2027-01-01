import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";

// Execute the same helper that is injected into the guest.
const authored = runInNewContext(readFileSync("runtime/mapping-guest.js","utf8") + "\nauthoredStyleText");
test("Vite CSS evidence separates only the compiler map after the complete source", () => {
  const source = "/* 💜 */ article { width: 200px; }\n";
  const text = source + "\n/*# sourceMappingURL=data:application/json;base64,e30= */";
  const style = {};
  const entry = {style, direct:true, text, sourceLength:source.length};
  assert.equal(authored(entry,style,text),source);
  assert.equal(authored(entry,{},text),text);
  for (const patch of [{direct:false},{moduleCss:true},{sourceLength:-1},
    {sourceLength:source.length-3},{text:source}]) {
    assert.equal(authored({...entry,...patch},style,text),text);
  }
  for (const extra of ["article{width:100px}", "/* other plugin */", "/*# sourceMappingURL=other.css */"]) {
    const value = text + extra;
    assert.equal(authored({...entry,text:value},style,value),value);
  }
});

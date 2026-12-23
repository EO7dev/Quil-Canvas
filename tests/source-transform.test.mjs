import {test} from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {difference,applyReplacement,inverseReplacement,applySpans,createSourcePatch,applySourcePatch,invertSourcePatch} from "../runtime/transform.mjs";
const digest=text=>createHash("sha256").update(text).digest("hex");
const fault=code=>error=>error.reason===code;
const version=(file,text)=>Object.freeze({file,text,revision:digest(text)});
test("bound deterministic patches and lossless inverses preserve BOM CRLF unicode and repeated literals",()=>{
  const before=version("file-one","\uFEFF// 🧭 café\r\nconst first=<h1>302</h1>;\r\nconst second=<h1>302</h1>;\r\n");
  const after=before.text.replace("second=<h1>302","second=<h1>32222");
  const p=createSourcePatch(before,after);
  assert.deepEqual(p,createSourcePatch(before,after));
  assert.equal(applySourcePatch(before,p),after);
  assert.equal(applySourcePatch(version(before.file,after),invertSourcePatch(before,p)),before.text);
  assert.ok(Object.isFrozen(p)); assert.ok(Object.isFrozen(before));
  assert.equal(p.start,before.text.lastIndexOf("302")+1);
});
test("surrogate-aware difference never emits half a unicode scalar",()=>{
  for(const [before,after] of [["a😀z","a😁z"],["a😀z","a🧭z"],["a😀z","aXz"],["aXz","a😀z"],["","😀"],["😀",""]]){
    const p=difference(before,after);
    assert.ok(p.expected.isWellFormed()&&p.replacement.isWellFormed());
    assert.equal(applyReplacement(before,p),after);
    assert.equal(applyReplacement(after,inverseReplacement(p)),before);
  }
});
test("wrong file/revision, stale equal-length bytes, invalid ranges and split unicode refuse before applying",()=>{
  const before=version("a","a😀 302 b");
  const p=createSourcePatch(before,"a😀 322 b");
  for(const wrong of [{...before,file:"b"},{...before,revision:"0".repeat(64)},version("a","a😀 303 b")])
    assert.throws(()=>applySourcePatch(wrong,p),fault("STALE_REVISION"));
  assert.throws(()=>applySourcePatch(before,{...p,expected:"9"}),fault("STALE_REVISION"));
  for(const bad of [{start:2,expected:"",replacement:"x"},{start:-1,expected:"",replacement:"x"},{start:100,expected:"",replacement:"x"},
    {start:1.5,expected:"",replacement:"x"},{start:1,expected:"\ud83d",replacement:"x"},
    {start:0,expected:"a",replacement:"\ud800"},{start:0,expected:"a",replacement:"\0"},
    {start:0,expected:"a",replacement:"x",extra:true}]){
    assert.throws(()=>applyReplacement(before.text,bad),fault("INVALID_PATCH"));
  }
  assert.throws(()=>applySourcePatch(before,{...p,end:p.start-1}),fault("INVALID_PATCH"));
  assert.throws(()=>difference("x","a".repeat(65537)),fault("UNSUPPORTED"));
});
test("parser-owned disjoint spans are evaluated against the immutable original",()=>{
  const text="A😀BCDE";
  assert.equal(applySpans(text,[{start:5,end:7,expected:"DE",replacement:"!"},{start:0,end:1,expected:"A",replacement:"alpha"}]),"alpha😀BC!");
  for(const bad of [[{start:2,end:3,expected:"",replacement:"x"}],
    [{start:3,end:5,expected:"BC",replacement:"x"},{start:4,end:6,expected:"CD",replacement:"y"}],
    [{start:3,end:3,expected:"",replacement:"x"},{start:3,end:3,expected:"",replacement:"y"}],
    [{start:4,end:3,expected:"",replacement:"x"}]]){
    assert.throws(()=>applySpans(text,bad),fault("INVALID_PATCH"));
  }
  assert.throws(()=>applySpans(text,[{start:3,end:4,expected:"Z",replacement:"x"}]),fault("STALE_REVISION"));
});

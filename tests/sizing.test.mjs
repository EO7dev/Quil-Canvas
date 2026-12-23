import {test} from "node:test";
import assert from "node:assert/strict";
import {sizingIntent,sourceSizingAllowed,utilitySizingToken} from "../runtime/sizing.mjs";
test("explicit typed sizing intents and unit preservation",()=>{
  for(const [p,n,s,expected] of [["width",50,"relative","50%"],["height",null,"auto","auto"],["width",null,"fill","100%"],["width",null,"hug","fit-content"],["width",120,null,"120px"],["width",0,"relative","0%"],["padding",8,"fixed","8px"]]) {
    // JSON array holes represent omitted values or strategies.
    assert.equal(sizingIntent(p,n??undefined,s??undefined)?.css,expected);
  }
  for(const q of [["width",101,"relative"],["width",10,"fill"],["padding",10,"relative"],["height",undefined,"fixed"],["width","50","relative"],["width",NaN,"fixed"]])
    assert.equal(sizingIntent(...q),null);
  const fixed=sizingIntent("width",20),explicit=sizingIntent("width",20,"fixed"),relative=sizingIntent("width",50,"relative");
  for(const [raw,intent,expected] of [["50%",fixed,false],["50%",explicit,true],["auto",relative,true],["var(--size)",relative,false],["calc(50% - 2px)",relative,false],["fit-content(4px)",relative,false],["120px",relative,true]])
    assert.equal(sourceSizingAllowed(raw,intent,"width"),expected);
  assert.equal(utilitySizingToken("md:",relative),"md:w-[50%]");
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { appearance,appearanceDefinitions } from "../src/engine/commands/appearance.mjs";
import { commandRequestSchema,commandResultSchema,commandValueSchema,commandJournalSchema } from "../src/engine/commands/protocol.mjs";

test("M07d property-specific finite literal grammar is shared and rejects CSS injection",()=>{
  const cases={"text-align":"center","justify-self":"start","align-self":"end","align-items":"center","justify-content":"start","font-family":"system-ui","font-size":"20px","font-weight":"600","font-style":"italic","line-height":"24px","letter-spacing":"2px",color:"#112233","background-color":"#abcdef","border-color":"#ffeedd","border-width":"4px","border-style":"dashed",opacity:"0.8"};
  for(const [p,v] of Object.entries(cases)){
    assert.equal(appearance.validAppearance(p,v),true,p);
    assert.equal(appearanceDefinitions().validAppearance(p,v),true);
    assert.equal(appearance.validCommandValue(p,12),false,p);
    assert.ok(commandRequestSchema.safeParse({action:"capabilities",instance:crypto.randomUUID(),property:p}).success);
    assert.ok(commandValueSchema.safeParse(v).success);
  }
  for(const bad of ["var(--color)","url(https://example.com)","#000000;display:none","!important","calc(1px)","rgba(0,0,0,0.5)","inherit","unset","initial","__proto__","1e3px","20%","10001px","red","NaN",{},null]){
    for(const p of appearance.properties)assert.equal(appearance.validAppearance(p,bad),false,p+":"+String(bad));
  }
  assert.equal(appearance.normalized("color","rgb(17, 34, 51)"),"#112233");
  assert.equal(appearance.observed("letter-spacing","normal"),"0px");
  assert.equal(appearance.sourceValue("letter-spacing","normal",false),null);
  assert.equal(appearance.validAppearance("letter-spacing","normal"),false);
  assert.equal(appearance.normalized("color","rgb(256, 0, 0)"),null);
  assert.equal(appearance.validAppearance("color","center"),false);
  assert.equal(appearance.validCommandValue("padding","20px"),false);
  assert.equal(appearance.commandCss("padding",12),"12px");
  assert.equal(appearance.commandCss("font-size","20px"),"20px");
  assert.equal(appearance.commandCss("color","center"),null);
  assert.equal(appearance.sourceValue("font-size",20,true),"20px");
  assert.equal(appearance.sourceValue("line-height",1.5,true),null);
  assert.equal(appearance.sourceValue("font-weight","bold",false),"700");
  assert.equal(appearance.jsxValue("font-size","20px",true),"20");
  assert.equal(appearance.jsxValue("color","#112233",false),'"#112233"');
});
test("M07d shorthand and physical/logical alias overlap is not ownership",()=>{
  for(const [p,k] of [["font-size","font"],["font-weight","font"],["line-height","font"],["background-color","background"],["border-color","border"],["border-color","border-top-color"],["border-width","border-inline"],["border-style","border-block-start-style"],["justify-self","place-self"],["justify-content","place-content"],["align-items","place-items"],["color","all"]])assert.ok(appearance.related(p,k),p+":"+k);
  assert.equal(appearance.related("border-width","border-top-color"),false);
  assert.equal(appearance.related("color","background-color"),false);
});
test("M07d receipt and editing values remain bound to their recorded property",()=>{
  const file=crypto.randomUUID(),command=crypto.randomUUID(),instance=crypto.randomUUID();
  const history={undo:0,redo:0};
  const editing={state:"editing",command,instance,sequence:1,value:"#112233",property:"color",scope:"instance",sourcePreview:"exact",history};
  assert.equal(commandResultSchema.safeParse(editing).success,true);
  assert.equal(commandResultSchema.safeParse({...editing,property:"font-size"}).success,false);
  assert.equal(commandResultSchema.safeParse({...editing,value:20}).success,false);
  const receipt={project:crypto.randomUUID(),command,transaction:crypto.randomUUID(),intent:"edit",before:{file,revision:"a".repeat(64)},after:{file,revision:"b".repeat(64)}};
  const check={file,revision:receipt.after.revision,site:crypto.randomUUID(),external:false,tag:"article",context:{kind:"base"},property:"color",value:"#112233"};
  const saved={state:"verified",command,property:"color",receipt,check,verification:"matched",history};
  assert.equal(commandResultSchema.safeParse(saved).success,true);
  assert.equal(commandResultSchema.safeParse({...saved,check:{...check,property:"background-color"}}).success,false);
  assert.equal(commandResultSchema.safeParse({...saved,check:{...check,value:"20px"}}).success,false);
  const metadata={version:1,command,signature:"a".repeat(64),sequence:1,intent:"edit",entry:crypto.randomUUID(),file,ordinal:1,scope:"instance",property:"color",valueBefore:"#112233",valueAfter:"#445566",patch:{start:10,expected:'"#112233"',replacement:'"#445566"'},binding:{owner:"main.jsx",siteBefore:crypto.randomUUID(),siteAfter:crypto.randomUUID(),tag:"article",external:false,verifiable:true,parent:null,index:0,siblings:1,parentCount:0,count:1},dependencies:[{path:"main.jsx",revision:"a".repeat(64)}]};
  assert.ok(commandJournalSchema.safeParse(metadata).success);
  assert.equal(commandJournalSchema.safeParse({...metadata,property:"font-size"}).success,false);
  const {property,...omitted}=metadata;
  assert.equal(commandJournalSchema.safeParse(omitted).success,false);
});

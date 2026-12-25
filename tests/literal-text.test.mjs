import { test } from "node:test";
import assert from "node:assert/strict";
import { parse } from "@babel/parser";
import { appearance,appearanceDefinitions } from "../src/engine/commands/appearance.mjs";
import { commandRequestSchema,commandResultSchema,commandJournalSchema } from "../src/engine/commands/protocol.mjs";
import { layoutArgsValid,layoutTools,matchesLayout } from "../runtime/layout-tools.mjs";
import { createSourcePatch,applySourcePatch,invertSourcePatch } from "../runtime/transform.mjs";
import { createHash } from "node:crypto";
import { z } from "zod";
const hash=text=>createHash("sha256").update(text).digest("hex");

test("M07e literal copy encodes entities, markup, braces and quotes as a single JSXText AST node",()=>{
  const samples=[
    ["A & B","A &amp; B"],["<img src=x onerror=\"run()\">","&lt;img src=x onerror=&quot;run()&quot;&gt;"],
    ["{run()} <script>boom</script>","&#123;run()&#125; &lt;script&gt;boom&lt;/script&gt;"],
    ["\"quote\" 'apostrophe' &amp; 🚀","&quot;quote&quot; &#39;apostrophe&#39; &amp;amp; 🚀"],
    ["你好, résumé, 👩‍💻","你好, résumé, 👩‍💻"],
  ];
  for(const [value,escaped] of samples){
    assert.equal(appearance.validText(value),true);
    assert.equal(appearance.escapeText(value),escaped);
    assert.equal(appearanceDefinitions().escapeText(value),escaped);
    const ast=parse("const node=<article>"+escaped+"</article>",{plugins:["jsx"]});
    const children=ast.program.body[0].declarations[0].init.children;
    assert.equal(children.length,1);
    assert.equal(children[0].type,"JSXText");assert.equal(children[0].value,value);
    assert.equal(appearance.commandCss("text",value),null);
    assert.equal(appearance.commandCurrent("text",value),value);
    const original="\ufeffconst node = <article>Old 🌱 &amp; copy</article>;\r\n// keep 👋\r\n";
    const next=original.replace("Old 🌱 &amp; copy",escaped);
    const source={file:"main.jsx",revision:hash(original),text:original};
    const patch=createSourcePatch(source,next);
    assert.equal(applySourcePatch(source,patch),next);
    assert.equal(applySourcePatch({file:source.file,revision:hash(next),text:next},invertSourcePatch(source,patch)),original);
  }
});
test("M07e bounds copy and rejects malformed Unicode, blank, control and multiline payloads",()=>{
  for(const v of ["","  "," lead","trail ","\n","a\r\nb","a\tb","\u0000","\ud800","\udfff","\u202eabc","\u2066abc","x".repeat(513),{}]){
    assert.equal(appearance.validText(v),false);
    assert.equal(appearance.escapeText(v),null);
    assert.equal(appearance.validCommandValue("text",v),false);
  }
  assert.ok(appearance.validText("x".repeat(512)));
  assert.ok(appearance.validText("🚀".repeat(256)));
  assert.equal(appearance.validText("🚀".repeat(257)),false);
  assert.equal(appearance.validCommandValue("text",24),false);
  assert.equal(appearance.validCommandValue("width","24px"),false);
  assert.equal(appearance.validCommandValue("color","<script>"),false);
  assert.equal(appearance.textTag("script"),false);assert.equal(appearance.textTag("textarea"),false);
  assert.ok(appearance.textProtectedAttribute("data-i18n-key"));assert.ok(appearance.textProtectedAttribute("contentEditable"));
});
test("M07e text evidence is private to studio commands and receipts bind the text property",()=>{
  const instance=crypto.randomUUID(),file=crypto.randomUUID(),command=crypto.randomUUID();
  assert.equal(layoutArgsValid("assess_layout_change",{property:"text",value:"Example"}),false);
  assert.equal(z.strictObject(layoutTools.assess_layout_change[1]).safeParse({instance,property:"text",value:"Example"}).success,false);
  assert.ok(commandRequestSchema.safeParse({action:"capabilities",instance,property:"text"}).success);
  const history={undo:0,redo:0};
  const editing={state:"editing",command,instance,sequence:1,value:"Hello & world",property:"text",scope:"instance",sourcePreview:"exact",history};
  assert.equal(commandResultSchema.safeParse(editing).success,true);
  assert.equal(commandResultSchema.safeParse({...editing,property:"font-size"}).success,false);
  const receipt={project:crypto.randomUUID(),command,transaction:crypto.randomUUID(),intent:"edit",before:{file,revision:"a".repeat(64)},after:{file,revision:"b".repeat(64)}};
  const check={file,revision:receipt.after.revision,site:crypto.randomUUID(),external:false,tag:"article",context:{kind:"base"},property:"text",value:"#112233"};
  const saved={state:"verified",command,property:"text",receipt,check,verification:"matched",history};
  assert.equal(commandResultSchema.safeParse(saved).success,true);
  assert.equal(commandResultSchema.safeParse({...saved,check:{...check,property:"color"}}).success,false);
  const report={instance,tool:"assess_layout_change",proposal:{property:"text",value:"Hello",strategy:"fixed"},constraints:[{property:"text"}],assessment:{measurement:"simulated",measured:120,appliedCss:null,textValue:"Hello"}};
  const query={instance,tool:"assess_layout_change",layout:{property:"text",value:"Hello"}};
  assert.equal(matchesLayout(report,query),true);
  assert.equal(matchesLayout({...report,assessment:{...report.assessment,appearance:"center"}},query),false);
  assert.equal(matchesLayout({...report,assessment:{...report.assessment,appliedCss:"Hello"}},query),false);
  const metadata={version:1,command,signature:"a".repeat(64),sequence:1,intent:"edit",entry:crypto.randomUUID(),file,ordinal:1,scope:"instance",property:"text",valueBefore:"Old",valueAfter:"New & chosen",patch:{start:10,expected:"Old",replacement:"New &amp; chosen"},binding:{owner:"main.jsx",siteBefore:crypto.randomUUID(),siteAfter:crypto.randomUUID(),tag:"article",external:false,verifiable:true,parent:null,index:0,siblings:1,parentCount:0,count:1},dependencies:[{path:"main.jsx",revision:"a".repeat(64)}]};
  assert.ok(commandJournalSchema.safeParse(metadata).success);
  assert.equal(commandJournalSchema.safeParse({...metadata,property:"padding"}).success,false);
  const {property,...omitted}=metadata;assert.equal(commandJournalSchema.safeParse(omitted).success,false);
});

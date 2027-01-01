// Read provenance supplied by the running Vite compiler, not a recompiled
// approximation or a matching color found elsewhere. Only exact, ordinary
// top-level rule/declaration mappings are sufficient.
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, lstatSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { decode } from "@jridgewell/sourcemap-codec";
import postcss from "postcss";
const scope=/^(?:\:root|html|\.dark|\.light)$/;
const digest=text=>createHash("sha256").update(text).digest("hex");
const MAX=4*1024*1024;
const pos=(a,b)=>a?.line===b?.line&&a?.column===b?.column;
const flat=rule=>rule.type==="rule"&&scope.test(rule.selector)&&rule.nodes.every(n=>n.type==="decl"||n.type==="comment");
const names=rule=>rule.nodes.filter(n=>n.type==="decl");
function compiledCss(code){
  if(typeof code!=="string"||code.length>MAX*2||!code.includes("__vite__updateStyle(__vite__id, __vite__css)"))return;
  // Vite emits a JSON string; never evaluate generated JavaScript.
  const literal=/^const __vite__css = ("(?:[^"\\\n\r]|\\.)*")$/m.exec(code);
  if(literal)try{return JSON.parse(literal[1])}catch{}
}
const mapComment=/\/\*# sourceMappingURL=data:application\/json[^,\s]*,([A-Za-z0-9+/=]+) \*\/\s*$/;
export function directGlobals(code,id,revision){
  try {
    const css=compiledCss(code),source=readFileSync(id,"utf8");
    return typeof css==="string"&&css.length<=MAX&&digest(source)===revision&&!/@import\b/i.test(source)&&css.replace(mapComment,"").trimEnd()===source.trimEnd();
  } catch{return false}
}
export function mappedGlobals(code,id,allowed){
  try{
    const css=compiledCss(code);
    if(typeof css!=="string")return [];
    if(css.length>MAX)return [];
    const source=mapComment.exec(css);
    if(!source)return [];
    const map=JSON.parse(Buffer.from(source[1],"base64").toString("utf8"));
    if(map.version!==3||map.sourceRoot||!Array.isArray(map.sources)||!Array.isArray(map.sourcesContent)||
      map.sources.length>512||map.sources.length!==map.sourcesContent.length||typeof map.mappings!=="string"||map.mappings.length>MAX)return [];
    const decoded=decode(map.mappings);
    const ownerByIndex=new Map();
    for(const [i,name] of map.sources.entries()){
      const content=map.sourcesContent[i];
      if(typeof name!=="string"||typeof content!=="string"||content.length>1500000||name.includes("\0")||/^[a-z]+:\/\//i.test(name))continue;
      const file=(isAbsolute(name)?resolve(name):resolve(dirname(id),name)).replaceAll("\\","/");
      if(!Object.hasOwn(allowed,file)||!file.endsWith(".css")||file.endsWith(".module.css"))continue;
      const st=lstatSync(file);
      if(!st.isFile()||st.nlink!==1||st.size>1500000||realpathSync(file).replaceAll("\\","/")!==file||readFileSync(file,"utf8")!==content)continue;
      const tree=postcss.parse(content);
      ownerByIndex.set(i,{owner:allowed[file],revision:digest(content),rules:tree.nodes.filter(flat)});
    }
    const original=where=>{
      const line=decoded[where.line-1]??[];
      const exact=line.filter(s=>s.length>=4&&s[0]===where.column-1);
      if(exact.length!==1)return;
      return {index:exact[0][1],line:exact[0][2]+1,column:exact[0][3]+1};
    };
    const result=[];
    for(const rule of postcss.parse(css.slice(0,source.index)).nodes.filter(flat)){
      const start=original(rule.source.start),entry=ownerByIndex.get(start?.index);
      if(!entry)continue;
      const prior=entry.rules.filter(r=>r.selector===rule.selector);
      if(prior.length!==1||!pos(prior[0].source.start,start))continue;
      for(const decl of names(rule)){
        if(!/^--[\w-]+$/.test(decl.prop)||decl.important||names(rule).filter(d=>d.prop===decl.prop).length!==1)continue;
        const d=names(prior[0]).filter(d=>d.prop===decl.prop);
        if(d.length!==1||d[0].important||d[0].value!==decl.value)continue;
        const a=original(decl.source.start),b=original(decl.source.end);
        if(a?.index!==start.index||b?.index!==start.index||!pos(a,d[0].source.start)||!pos(b,d[0].source.end))continue;
        result.push({owner:entry.owner,revision:entry.revision,scope:rule.selector,name:decl.prop});
        if(result.length>2048)return [];
      }
    }
    return result;
  }catch{return []} // Unusable maps are not proof. Keep inventory read-only.
}

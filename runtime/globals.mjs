import { Worker } from "node:worker_threads";
import postcss from "postcss";
import valueParser from "postcss-value-parser";
import { parse } from "@babel/parser";
import traverse from "@babel/traverse";
import { hash } from "../src/engine/project/disk.ts";
import { current } from "./recovery.mjs";
import {globalValues} from "./globals-values.mjs";
import {expressionGraph} from "./expression-trace.mjs";

const walk = traverse.default ?? traverse;
const hex = /^#(?:[a-f\d]{3,4}|[a-f\d]{6}|[a-f\d]{8})$/i;
const scalar = /^(?:\d+|\d*\.\d+)(px|rem|em|ms|s)$/;
function category(name, value) {
  const n = name.replace(/^--/, "");
  if (/^(transition|animation|duration|ease|delay|motion)/.test(n))
    return "Motion";
  if (/shadow|filter|opacity|gradient/.test(n + value)) return "Effects";
  if (
    /color|^(fill|stroke)$/.test(n) ||
    /^(#|(?:oklch|oklab|hwb|rgba?|hsla?|color)\()/.test(value)
  )
    return "Colours";
  if (/font|line-height|letter-spacing|tracking|leading|^text-/.test(n))
    return "Typography";
  if (/radius|border|outline/.test(n)) return "Borders";
  if (/padding|gap|margin|space|spacing/.test(n)) return "Spacing";
  if (/width|height|size|breakpoint|screens|basis/.test(n)) return "Sizing";
  if (n.startsWith("background")) return "Colours";
  return name.startsWith("--") ? "Other" : "";
}
function references(value) {
  const refs=[],fallbackRefs=[];
  function visit(nodes,fallback=false){
    for(const node of nodes){
      if(node.type!=="function")continue;
      if(node.value.toLowerCase()!=="var"){visit(node.nodes,fallback);continue;}
      const comma=node.nodes.findIndex(n=>n.type==="div"&&n.value===",");
      const name=(comma<0?node.nodes:node.nodes.slice(0,comma)).filter(n=>n.type!=="space"&&n.type!=="comment");
      if(name.length===1&&name[0].type==="word"&&name[0].value.startsWith("--")){
        refs.push(name[0].value);if(fallback)fallbackRefs.push(name[0].value);
      }
      if(comma>=0)visit(node.nodes.slice(comma+1),true);
    }
  }
  visit(valueParser(value).nodes);return {refs,fallbackRefs};
}
export function extract(file, text) {
  const rows = [],
    revision = hash(text);
  function add(name, value, scope, line, offset, token = false, plain = false,info={}) {
    if (
      !value ||
      value.length > 400 ||
      scope.length > 300 ||
      name.length > 120 ||
      /url\s*\(/i.test(value)
    )
      return;
    const parsedRefs=references(value);
    const refs=info.refs??parsedRefs.refs,fallbackRefs=parsedRefs.fallbackRefs;
    const section = category(name, value);
    if (!section && !refs.length && !info.reason) return;
    rows.push({
      name,
      value,
      scope,
      kind: token ? "token" : "style",
      line,
      file,
      token,
      section: section || "Other",
      refs,fallbackRefs,
      plain,
      inference:info.inference,reason:info.reason,
      id: hash(
        JSON.stringify([file, token ? "token" : "style", offset, revision]),
      ),
    });
  }
  if (/^tailwind\.config\.[cm]?[jt]s$/.test(file)) {
    // Inspect literal theme entries only. Do not import application config.
    const ast = parse(text, {
      sourceType: "unambiguous",
      plugins: ["typescript"],
    });
    const groups = new Set([
      "colors",
      "spacing",
      "fontSize",
      "fontWeight",
      "fontFamily",
      "lineHeight",
      "letterSpacing",
      "borderRadius",
      "boxShadow",
      "screens",
      "transitionDuration",
      "transitionTimingFunction",
      "width",
      "height",
    ]);
    function entries(node, path) {
      if (path.length > 8) return;
      for (const field of node.properties ?? []) {
        if (field.type !== "ObjectProperty" || field.computed) continue;
        const key = String(field.key.name ?? field.key.value);
        if (!path.length && key !== "extend" && !groups.has(key)) continue;
        const next = key === "extend" ? path : [...path, key];
        if (field.value.type === "ObjectExpression") entries(field.value, next);
        if (
          next.length > 1 &&
          ["NumericLiteral", "StringLiteral"].includes(field.value.type)
        ) {
          const name =
            "--" +
            next.join("-").replace(/[A-Z]/g, (c) => "-" + c.toLowerCase());
          add(
            name,
            String(field.value.value),
            "Tailwind config",
            field.loc.start.line,
            field.start,
            true,
          );
        }
      }
    }
    walk(ast, {
      ObjectProperty({ node }) {
        if (
          !node.computed &&
          (node.key.name ?? node.key.value) === "theme" &&
          node.value.type === "ObjectExpression"
        )
          entries(node.value, []);
      },
    });
  } else if (file.endsWith(".css")) {
    const root=postcss.parse(text,{from:undefined});
    root.walkAtRules("property",rule=>{
      if(/^--[\w-]+$/.test(rule.params)){
        const syntax=rule.nodes?.find(n=>n.type==="decl"&&n.prop==="syntax")?.value??"unknown";
        rows.push({name:rule.params,value:syntax.slice(0,400),scope:"@property registration",kind:"registration",line:rule.source.start.line,file,token:false,section:"Other",refs:[],fallbackRefs:[],plain:false,id:hash(JSON.stringify([file,"registration",rule.source.start.offset,revision]))});
      }
    });
    root.walkDecls((d) => {
      const trail = [];
      for (let p = d.parent; p && p.type !== "root"; p = p.parent)
        trail.unshift(p.selector ?? "@" + p.name + " " + p.params);
      add(
        d.prop,
        d.value,
        trail.join(" › "),
        d.source.start.line,
        d.source.start.offset,
        d.prop.startsWith("--"),
        trail.length === 1 &&
          d.parent.type === "rule" &&
          !d.important &&
          !d.raws.value &&
          !file.endsWith(".module.css"),
      );
    });
  } else if (
    /\.[cm]?[jt]sx?$/.test(file) &&
    /styled-components|@emotion|\bstyle\s*=|\bvar\(|\bclassName\s*=/.test(text)
  ) {
    const ast = parse(text, {
      sourceType: "unambiguous",
      plugins: ["typescript", "jsx", "decorators-legacy"],
    });
    let trace;
    function alternatives(path){
      if(!path?.node||!trace)return {values:[],state:"runtime",reason:"Expression unavailable"};
      const result=trace(path);
      const values=result.state==="inferred"?[result.value]:result.alternatives;
      return {values:[...new Set(values.filter(v=>["string","number"].includes(typeof v)&&String(v).length<=160))].slice(0,8),state:result.state,reason:result.reasons.join(", ")||"Not independently rendered"};
    }
    function classes(value,scope,line,offset,inference){
      let i=0;
      for(const raw of value.split(/\s+/).filter(Boolean).slice(0,200)){
        const m=/^([\w:-]+)-\[([^\s\]]+)\]$/.exec(raw);
        if(m){
          const prop=m[1].split(":").pop();
          const name={bg:"background",text:hex.test(m[2])?"color":"font-size",p:"padding",m:"margin",gap:"gap",rounded:"border-radius",w:"width",h:"height",duration:"duration"}[prop];
          if(typeof name==="string")add(name,m[2],scope+" · "+m[1],line,`${offset}:${i++}`,false,false,{inference});
          continue;
        }
        // Candidate Tailwind v4 theme links. The installed compiler and live
        // cascade decide whether the class exists and wins; no write follows.
        const name=raw.split(":").at(-1);
        const candidate=/^(bg|text|border|rounded|font|gap|p|m|w|h|duration)-([a-z0-9][\w-]*)$/.exec(name);
        if(!candidate)continue;
        const [_,family,key]=candidate;
        const map={bg:["background-color","color"],text:["color","color"],border:["border-color","color"],rounded:["border-radius","radius"],font:["font-family","font"],gap:["gap","spacing"],p:["padding","spacing"],m:["margin","spacing"],w:["width","spacing"],h:["height","spacing"],duration:["duration","duration"]};
        const [property,token]=map[family];
        const refs=["--"+token+"-"+key,...(family==="text"?["--text-"+key]:family==="font"?["--font-weight-"+key]:["gap","p","m","w","h"].includes(family)?["--spacing"]:[])];
        add(property,raw,scope+" · compiler candidate",line,`${offset}:${i++}`,false,false,{refs,inference:"compiler-candidate"});
      }
    }
    walk(ast, {
      Program(p){trace=expressionGraph(new Map([[file,p]]),new Map());},
      TaggedTemplateExpression(p) {
        const {tag,quasi}=p.node;
        const ident=tag.type==="MemberExpression"?tag.object:tag;
        if(ident.type!=="Identifier")return;
        const source=p.scope.getBinding(ident.name)?.path.parentPath?.node?.source?.value;
        if(!["styled-components","@emotion/styled","@emotion/react"].includes(source))return;
        const literal=quasi.quasis[0];
        const paths=p.get("quasi").get("expressions");
        let candidates=[literal.value.raw];
        for(const [i,path] of paths.entries()){
          const {values}=alternatives(path);
          if(!values.length||candidates.length*values.length>8){candidates=[];break;}
          candidates=candidates.flatMap(prefix=>values.map(v=>prefix+String(v)+quasi.quasis[i+1].value.raw));
        }
        let count=0;
        for(const [i,css] of candidates.entries())try{
          postcss.parse("x{"+css+"}",{from:undefined}).walkDecls(d=>{
            add(d.prop,d.value,source+(paths.length?" · possible template":" · static template"),literal.loc.start.line+d.source.start.line-1,`${literal.start}:${i}:${d.source.start.offset}`,false,false,{inference:paths.length?"possible":undefined});count++;
          });
        }catch{}
        if(paths.length&&!count)add("Dynamic style","Runtime expression",source+" · template",literal.loc.start.line,literal.start,false,false,{inference:"unknown",reason:"Cannot safely resolve this template's declarations"});
      },
      JSXAttribute(p){
        const n=p.node,v=n.value?.expression??n.value;
        if(n.name.name==="style"&&v?.type==="ObjectExpression"){
          const props=p.get("value").get("expression").get("properties");
          for(const [i,a] of v.properties.entries()){
            if(a.computed||a.type!=="ObjectProperty")continue;
            const key=a.key.name??a.key.value;if(typeof key!=="string")continue;
            const name=key.startsWith("--")?key:key.replace(/[A-Z]/g,c=>"-"+c.toLowerCase());
            const conditional=v.properties.some(x=>x.type==="SpreadElement");
            if(["StringLiteral","NumericLiteral"].includes(a.value?.type)){
              add(name,String(a.value.value),"Inline style",a.loc.start.line,a.start,false,false,{inference:conditional?"possible":undefined});
            }else{
              const result=alternatives(props[i].get("value"));
              if(!result.values.length)add(name,"Runtime value","Inline style · expression",a.loc.start.line,a.start,false,false,{inference:"unknown",reason:result.reason});
              else result.values.forEach((value,j)=>add(name,String(value),"Inline style · expression",a.loc.start.line,`${a.start}:${j}`,false,false,{inference:conditional||result.state!=="inferred"?"possible":"inferred",reason:result.reason}));
            }
          }
        }
        if(n.name.name==="className") {
          if(v?.type==="StringLiteral")classes(v.value,"Utility",n.loc.start.line,n.start);
          else if(n.value?.type==="JSXExpressionContainer"){
            const result=alternatives(p.get("value").get("expression"));
            if(!result.values.length)add("Dynamic classes","Runtime expression","Utility · expression",n.loc.start.line,n.start,false,false,{inference:"unknown",reason:result.reason});
            else result.values.filter(v=>typeof v==="string").forEach((value,i)=>classes(value,"Utility · expression",n.loc.start.line,`${n.start}:${i}`,result.state==="inferred"?"inferred":"possible"));
          }
        }
      },
    });
  }
  return rows;
}
export function inventory(rows, partial = false) {
  const registered=new Set(rows.filter(r=>r.kind==="registration").map(r=>r.name));
  const byName = new Map(),
    uses = new Map(),
    counts = new Map();
  for (const r of rows) {
    if (r.token) {
      const k = JSON.stringify([r.name, r.scope]);
      counts.set(k, (counts.get(k) ?? 0) + 1);
      byName.set(r.name, (byName.get(r.name) ?? 0) + 1);
    }
    for (const ref of r.refs) {
      if (!uses.has(ref)) uses.set(ref, new Set());
      uses.get(ref).add(r);
    }
  }
  const memo = new Map();
  function candidates(key) {
    if (memo.has(key)) return memo.get(key);
    const queue = new Set([key]),
      sites = new Set();
    let limited = false, cyclic=false;
    const fallbackSites=new Set();
    outer: for (const n of queue)
      for (const site of uses.get(n) ?? []) {
        if (sites.size >= 512) {
          limited = true;
          break outer;
        }
        sites.add(site);
        if(site.fallbackRefs?.includes(n))fallbackSites.add(site);
        if (site.token) {if(site.name===key)cyclic=true;queue.add(site.name);}
      }
    const result = {
      count: sites.size,
      limited,cyclic,fallbacks:fallbackSites.size,
      sites: [...sites]
        .slice(0, 16)
        .map((s) => s.file + ":" + s.line + " · " + s.name),
    };
    memo.set(key, result);
    return result;
  }
  return rows.map(({ plain, ...r }) => {
    const impact = r.token ? candidates(r.name) : undefined;
    const format=globalValues.format(r.value,r.name);
    const unit = scalar.exec(r.value)?.[1];
    const editable =
      !partial &&
      r.token &&
      !registered.has(r.name) && !impact.cyclic &&
      plain &&
      /^(:root|html|\.dark|\.light)$/.test(r.scope) &&
      /^--[\w-]+$/.test(r.name) &&
      counts.get(JSON.stringify([r.name, r.scope])) === 1 &&
      !impact.limited &&
      impact.count > 0 &&
      (["hex","oklch","opacity","font-weight","line-height"].includes(format) ||
        (unit &&
          ["Typography", "Spacing", "Sizing", "Borders", "Motion"].includes(
            r.section,
          )));
    return {
      ...r,
      impact,
      variants: byName.get(r.name) ?? 0,
      format: editable ? format : "",
      extractable:!partial&&plain&&!r.token&&/^([a-zA-Z][\w-]*|\.[a-zA-Z_][\w-]*)$/.test(r.scope)&&["color","background-color"].includes(r.name)&&hex.test(r.value)&&!r.refs.length,
      reason:registered.has(r.name)?"Registered variable needs contextual resolution":impact?.cyclic?"A possible alias cycle needs context":r.reason,
    };
  });
}
export function allowed(row,value){
  return !!row?.format&&globalValues.format(row.value,row.name)===row.format&&globalValues.allowed(row.value,value,row.name);
}
function parseBatch(batch) {
  // Avoid worker startup on small incremental changes.
  if (
    batch.length <= 12 &&
    batch.reduce((sum, item) => sum + item.text.length, 0) < 48000
  )
    return batch.map(({ file, text }) => {
      try {
        return { file, rows: extract(file, text) };
      } catch {
        return { file };
      }
    });
  return new Promise((resolve, reject) => {
    const worker = new Worker(
      new URL("./globals-worker.mjs", import.meta.url),
      {
        workerData: batch,
        execArgv: [],
        resourceLimits: { maxOldGenerationSizeMb: 256 },
      },
    );
    const timeout = setTimeout(() => {
      void worker.terminate();
      reject(Object.assign(Error(), { reason: "PROJECT_LIMIT" }));
    }, 15000);
    worker.once("error", reject);
    worker.once("message", resolve);
    worker.once("exit", () => {
      clearTimeout(timeout);
      reject(Object.assign(Error(), { reason: "PROJECT_LIMIT" }));
    });
  });
}
export async function readGlobals(
  s,
  lease,
  names,
  version,
  check,
  configs = [],
) {
  const cache = new Map(),
    issues = [],
    batch = [],
    rows = [];
  let bytes = 0;
  for (const [i, file] of [...new Set([...configs.map((c) => c.path), ...names])].entries()) {
    if (i % 12 === 0) {
      await new Promise((resolve) => setImmediate(resolve));
      check();
    }
    if (i >= 512) {
      issues.push({ file, reason: "PROJECT_LIMIT" });
      break;
    }
    const rev =
      configs.find((c) => c.path === file)?.revision ??
      lease.resolve(file).revision;
    const owner = names.includes(file) ? lease.resolve(file).file : undefined;
    let entry = s.cache?.get(file);
    if (entry?.rev !== rev || entry?.owner !== owner) {
      const item = current(lease.root, file);
      if (item.revision !== rev)
        throw Object.assign(Error(), { reason: "STALE_REVISION" });
      if (item.bytes.length > 1500000) {
        issues.push({ file, reason: "PROJECT_LIMIT" });
        continue;
      }
      entry = { rev, bytes: item.bytes.length, owner };
      if (bytes + entry.bytes <= 8000000) batch.push({ file, text: item.bytes.toString("utf8") });
    }
    bytes += entry.bytes;
    if (bytes > 8000000) {
      issues.push({ file, reason: "PROJECT_LIMIT" });
      break;
    }
    cache.set(file, entry);
  }
  let parsed;
  try { parsed = await parseBatch(batch); } catch {
    parsed = batch.map(({file})=>({file}));
    issues.push({file:"",reason:"INDEX_WORKER_UNAVAILABLE"});
  }
  check();
  for (const { file, rows } of parsed) {
    if (!rows) {
      issues.push({ file, reason: "UNREADABLE_STYLE" });
      cache.delete(file);
    } else cache.get(file).rows = rows;
  }
  for (const [file, entry] of cache) {
    if(!Array.isArray(entry.rows)){issues.push({file,reason:"UNREADABLE_STYLE"});continue;}
    if (rows.length + entry.rows.length > 25000) {
      issues.push({ file, reason: "PROJECT_LIMIT" });
      break;
    }
    for (const row of entry.rows) rows.push({...row, owner:entry.owner, revision:entry.rev});
  }
  check();
  if (lease.inputsCurrent?.() === false) throw Object.assign(Error(),{reason:"STALE_REVISION"});
  s.cache = cache;
  return (s.globals = {
    version,
    issues,
    rows: inventory(rows, !!issues.length),
  });
}

// Explicit extraction is a separate capability from changing a shared value.
// Match reviewed authored spans only; never consolidate by equality alone.
export function planExtraction(index, files, input) {
  const fail=(reason="INVALID_INPUT")=>{throw Object.assign(Error(reason),{reason});};
  if(!input||!Array.isArray(input.ids)||input.ids.length<2||input.ids.length>32||new Set(input.ids).size!==input.ids.length||
    typeof input.name!=="string"||!/^--[a-z][a-z0-9-]{1,63}$/.test(input.name)||input.name.startsWith("--quil-"))fail();
  const rows=input.ids.map(id=>index.rows.find(r=>r.id===id)),first=rows[0];
  if(!first||rows.some(r=>!r?.extractable||!r.owner||r.name!==first.name||r.value!==first.value))fail("UNSUPPORTED");
  const selectedFiles=[...new Set(rows.map(r=>r.file))];
  // Cross-file extraction is never an implicit choice of token owner. The
  // destination must be a specific reviewed source file.
  const destination=input.destination??(selectedFiles.length===1?selectedFiles[0]:undefined);
  if(typeof destination!=="string"||!selectedFiles.includes(destination))fail("INVALID_INPUT");
  if(index.rows.some(r=>r.name.toLowerCase()===input.name.toLowerCase()||r.refs.some(ref=>ref.toLowerCase()===input.name.toLowerCase()))||[...files.values()].some(text=>text.toLowerCase().includes(input.name.toLowerCase())))fail("AMBIGUOUS_SOURCE");
  const edits=[],groups=[];
  for(const file of [destination,...selectedFiles.filter(f=>f!==destination).sort()]){
    const selectedRows=rows.filter(r=>r.file===file),owner=selectedRows[0].owner,revision=selectedRows[0].revision,before=files.get(file);
    if(typeof before!=="string"||hash(before)!==revision||selectedRows.some(r=>r.revision!==revision||r.owner!==owner))fail("STALE_REVISION");
    const tree=postcss.parse(before),spans=[];
    if(file===destination){
      const rootRules=tree.nodes.filter(n=>n.type==="rule"&&n.selector===":root");
      if(rootRules.length!==1||rootRules[0].nodes.some(n=>n.type!=="decl"&&n.type!=="comment"))fail("UNSUPPORTED");
      const root=rootRules[0],close=root.source.end.offset-1;
      if(before[close]!=="}")fail("INVALID_PATCH");
      const suffix=root.nodes.some(n=>n.type==="decl")&&!root.raws.semicolon?";":"";
      spans.push({start:close,end:close,expected:"",replacement:suffix+input.name+":"+first.value+";"});
      edits.push({file,name:input.name,scope:":root",value:"",next:first.value,owner,revision,extraction:true,insert:true});
    }
    const selected=new Set(selectedRows.map(r=>r.id));
    tree.walkDecls(d=>{
      const id=hash(JSON.stringify([file,"style",d.source.start.offset,revision]));
      if(!selected.has(id))return;
      if(d.parent.parent!==tree||d.important||d.raws.value||d.parent.nodes.filter(n=>n.type==="decl"&&n.prop===d.prop).length!==1||d.parent.nodes.some(n=>n.type!=="decl"&&n.type!=="comment"))fail("AMBIGUOUS_SOURCE");
      const start=d.source.start.offset+d.prop.length+d.raws.between.length;
      if(before.slice(start,start+d.value.length)!==first.value)fail("STALE_REVISION");
      const next="var("+input.name+")";
      spans.push({start,end:start+d.value.length,expected:d.value,replacement:next});
      edits.push({file,name:d.prop,scope:d.parent.selector,value:d.value,next,owner,revision,extraction:true});
      selected.delete(id);
    });
    if(selected.size)fail("AMBIGUOUS_SOURCE");
    groups.push({file,before,spans});
  }
  if(new Set(edits.slice(1).map(r=>r.scope)).size!==rows.length)fail("AMBIGUOUS_SOURCE");
  return {...groups[0],groups,edits};
}

// Parse a deliberately bounded declarative profile. Never import, eval, or
// transform user-owned configuration code during discovery/review.
import { parse, parseExpression } from "@babel/parser";
import postcss from "postcss";
import { constants, readdirSync, existsSync, statSync, lstatSync, readFileSync, openSync, fstatSync, closeSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import { createRequire } from "node:module";
import { hash } from "../src/engine/project/disk.ts";
import { nextConfigEntries, nextConfigStamp } from "../src/engine/project/next-inputs.ts";

const maxConfig = 128 * 1024;
const nextNames = new Set(["next.config.js","next.config.mjs","next.config.ts"]);
const cssNames = new Set(["postcss.config.js","postcss.config.mjs","postcss.config.cjs","postcss.config.json"]);
const jsNames = new Set(["tsconfig.json","jsconfig.json"]);
const allowedNames = new Set([...nextNames,...cssNames,...jsNames,"tsconfig.base.json","quil.next.json","tailwind.config.ts"]);
const goodKey = k => !["__proto__","prototype","constructor"].includes(k);
const record = v => v !== null && typeof v === "object" && !Array.isArray(v);
const has = (obj,key) => Object.hasOwn(obj,key);
function unsupported(message) {
  throw Object.assign(Error(message), {code:"NEXT_CONFIG_UNSUPPORTED"});
}

function read(root, name) {
  const path=join(root,name), before=lstatSync(path);
  if (!before.isFile() || before.nlink !== 1 || before.size > maxConfig || realpathSync(path) !== path)
    unsupported("Configuration must be a regular, bounded project file: "+name);
  const fd=openSync(path,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
  try {
    const opened=fstatSync(fd);
    if (!opened.isFile() || opened.nlink !== 1 || opened.size > maxConfig || opened.ino !== before.ino || opened.dev !== before.dev || opened.ctimeMs !== before.ctimeMs)
      unsupported("Configuration changed while being reviewed: "+name);
    const bytes=readFileSync(fd), after=lstatSync(path);
    if (bytes.length!==opened.size || after.ino!==opened.ino || after.dev!==opened.dev || after.ctimeMs!==opened.ctimeMs || after.size!==opened.size || realpathSync(path)!==path)
      unsupported("Configuration changed while being reviewed: "+name);
    const text=bytes.toString("utf8");
    if (!Buffer.from(text).equals(bytes)||text.includes("\0")) unsupported("Invalid configuration encoding: "+name);
    return text;
  } finally { closeSync(fd); }
}

function literal(node,depth=0) {
  if (depth > 20) unsupported("Configuration is too deeply nested.");
  switch (node?.type) {
    case "TSAsExpression":
    case "TSSatisfiesExpression": return literal(node.expression,depth+1);
    case "StringLiteral": case "BooleanLiteral": return node.value;
    case "NumericLiteral": if (Number.isFinite(node.value)) return node.value; break;
    case "NullLiteral": return null;
    case "ArrayExpression": return node.elements.map(n=>literal(n,depth+1));
    case "ObjectExpression": {
      const result=Object.create(null);
      for (const prop of node.properties) {
        if (prop.type!=="ObjectProperty" || prop.computed || prop.shorthand) break;
        const key=prop.key.type==="Identifier"? prop.key.name:prop.key.type==="StringLiteral"?prop.key.value:prop.key.type==="NumericLiteral"?String(prop.key.value):null;
        if (key===null||!goodKey(key)||has(result,key)) unsupported("Invalid or duplicate configuration key.");
        result[key]=literal(prop.value,depth+1);
      }
      if (Object.keys(result).length===node.properties.length) return result;
      break;
    }
  }
  unsupported("Only literal configuration objects are supported; no functions, imports or computed values.");
}
function expression(node, bindings) {
  while (node?.type==="TSAsExpression"||node?.type==="TSSatisfiesExpression") node=node.expression;
  return node?.type==="Identifier" && bindings.has(node.name) ? bindings.get(node.name) : literal(node);
}
function jsonLiteral(node,depth=0){
  if(depth>20) unsupported("Configuration is too deeply nested.");
  if(node?.type==="ObjectExpression"){
    const result=Object.create(null);
    for(const prop of node.properties){
      if(prop.type!=="ObjectProperty"||prop.computed||prop.shorthand||prop.key.type!=="StringLiteral"||
        !prop.key.extra?.raw?.startsWith('"')||!goodKey(prop.key.value)||has(result,prop.key.value))
        unsupported("Configuration JSON must have unique quoted keys.");
      result[prop.key.value]=jsonLiteral(prop.value,depth+1);
    }
    return result;
  }
  if(node?.type==="ArrayExpression") return node.elements.map(n=>jsonLiteral(n,depth+1));
  if(node?.type==="StringLiteral" && node.extra?.raw?.startsWith('"')) return node.value;
  if(node?.type==="BooleanLiteral") return node.value;
  if(node?.type==="NullLiteral") return null;
  if(node?.type==="NumericLiteral"&&Number.isFinite(node.value)&&/^\d+(?:\.\d+)?(?:[Ee][+-]?\d+)?$/.test(node.extra?.raw??"")) return node.value;
  unsupported("Unsupported JSON configuration value.");
}
function staticModule(text,name,moduleType) {
  try {
    if(name.endsWith(".json")) {
      if(cssNames.has(name)) JSON.parse(text);
      return jsonLiteral(parseExpression(text));
    }
    const ast=parse(text,{sourceType:"unambiguous",plugins:name.endsWith(".ts")?["typescript"]:[]});
    if(name==="tailwind.config.ts"){
      // Recognize one plugin reference as data. Never run the original module.
      for(const node of ast.program.body){
        const obj=node.type==="VariableDeclaration"?node.declarations[0]?.init:node.declaration;
        if(obj?.type!=="ObjectExpression")continue;
        for(const prop of obj.properties){
          if(prop.key?.name!=="plugins"||prop.value?.type!=="ArrayExpression")continue;
          for(const item of prop.value.elements){
            if(item?.type==="CallExpression" && item.callee.type==="Identifier" && item.callee.name==="require" &&
              item.arguments.length===1 && item.arguments[0].type==="StringLiteral" && item.arguments[0].value==="@tailwindcss/forms")
              Object.assign(item,{type:"StringLiteral",value:"@tailwindcss/forms"});
          }
        }
      }
    }
    if(ast.program.directives.length) unsupported("Config directives are not supported.");
    const bindings=new Map();
    let exported,result;
    const cjs=name.endsWith(".cjs")||name.endsWith(".js")&&moduleType!=="module";
    for(const node of ast.program.body){
      if(node.type==="ImportDeclaration"&&node.importKind==="type"&&node.source.value===(name==="tailwind.config.ts"?"tailwindcss":"next")&&!cjs) continue;
      if(node.type==="VariableDeclaration" && node.kind==="const" && !exported){
        for(const decl of node.declarations){
          if(decl.id.type!=="Identifier"||bindings.has(decl.id.name)) unsupported("Config must export a literal object.");
          bindings.set(decl.id.name,literal(decl.init));
        }
      }else if(node.type==="ExportDefaultDeclaration"&&!exported&&!cjs){
        result=expression(node.declaration,bindings); exported=true;
      }else if(node.type==="ExpressionStatement"&&!exported&&cjs&&node.expression.type==="AssignmentExpression"&&node.expression.operator==="="){
        const {left,right}=node.expression;
        if(left.type!=="MemberExpression"||left.computed||left.object.type!=="Identifier"||left.object.name!=="module"||left.property.type!=="Identifier"||left.property.name!=="exports"||bindings.has("module")) unsupported("Config must export a literal object.");
        result=expression(right,bindings); exported=true;
      }else unsupported("Custom configuration code is unsupported: "+name);
    }
    if(!exported||!record(result)) unsupported("Config must export a literal object: "+name);
    return result;
  } catch(e) {
    if(e.code==="NEXT_CONFIG_UNSUPPORTED") throw e;
    unsupported("Cannot safely parse "+name);
  }
}

function keys(obj,allowed,label) {
  if(!record(obj)) unsupported("Expected an object in "+label);
  const key=Object.keys(obj).find(k=>!allowed.includes(k));
  if(key!==undefined)unsupported("Unsupported option in "+label+": "+(/^[a-zA-Z0-9_-]{1,64}$/.test(key)?key:"unknown"));
}
function nextOptions(value) {
  // Options that do not require arbitrary configuration evaluation, external
  // code, routes/assets outside the mirror, or a custom compiler.
  const booleans=["reactStrictMode","poweredByHeader","compress","productionBrowserSourceMaps"];
  keys(value,[...booleans,"devIndicators","images","basePath","trailingSlash","transpilePackages"],"next.config");

  for(const [key,v] of Object.entries(value)){
    if(key==="basePath"){
      if(typeof v!=="string" || v.length>192 || !/^(?:\/[A-Za-z0-9_-]+)*$/.test(v))unsupported("Expected a local basePath.");
    } else if(key==="transpilePackages"){
      if(!Array.isArray(v)||v.length>32||v.some(p=>typeof p!=="string"||! /^(?:@[a-z0-9_-]+\/)?[a-z0-9_-]+$/.test(p)))unsupported("Invalid transpiled package name.");
    } else if(key==="images"){
      keys(v,["unoptimized"],"images");
      if(typeof v.unoptimized!=="boolean")unsupported("Expected boolean images.unoptimized");
    } else if(key==="devIndicators") {
      if(v!==false) {
        keys(v,["position"],"devIndicators");
        if(!["top-left","top-right","bottom-left","bottom-right"].includes(v.position)) unsupported("Unsupported devIndicators position.");
      }
    } else if(typeof v!=="boolean") unsupported("Next option must be boolean: "+key);
  }
  return value;
}

// A narrow relative-path grammar. No inherited configs, absolute paths, parent
// traversal, plugins loading code, type roots elsewhere, or wildcard alias to
// arbitrary dependencies. Paths are preserved exactly, not rewritten.
const relativePattern = v => typeof v==="string" && v.length<=256 &&
  /^(?:\.\/?|\.?\/?[A-Za-z0-9_@.\-*/]+)$/.test(v) &&
  !v.startsWith("/") && !v.split("/").some(p=>p===".."||p==="node_modules") &&
  !v.includes("//") && !v.includes("\\");
function privatePath(v){return relativePattern(v)&&!v.includes("*");}
function tsOptions(config) {
  keys(config,["compilerOptions","include","exclude","files"],"tsconfig/jsconfig");
  for(const field of ["include","exclude","files"])
    if(has(config,field)&&(!Array.isArray(config[field])||config[field].length>128||!config[field].every(v=>relativePattern(v)||v==="node_modules")))
      unsupported("Unsupported "+field+" in tsconfig/jsconfig.");
  const opts=config.compilerOptions??{};
  const booleans=["declaration","declarationMap","noUncheckedIndexedAccess","allowJs","checkJs","skipLibCheck","strict","noEmit","esModuleInterop","allowSyntheticDefaultImports","resolveJsonModule","isolatedModules","incremental","forceConsistentCasingInFileNames","strictNullChecks","noImplicitAny","noFallthroughCasesInSwitch","noUnusedLocals","noUnusedParameters","verbatimModuleSyntax","allowImportingTsExtensions"];
  keys(opts,[...booleans,"moduleDetection","target","lib","module","moduleResolution","jsx","plugins","paths","baseUrl"],"compilerOptions");
  for(const key of booleans) if(has(opts,key)&&typeof opts[key]!=="boolean") unsupported("Unsupported compiler option: "+key);
  for(const key of ["moduleDetection","target","module","moduleResolution","jsx"])
    if(has(opts,key)&&!(typeof opts[key]==="string"&&/^[A-Za-z0-9-]{1,32}$/.test(opts[key]))) unsupported("Unsupported compiler option: "+key);
  if(has(opts,"lib")&&(!Array.isArray(opts.lib)||opts.lib.length>16||!opts.lib.every(v=>typeof v==="string"&&/^[\w.-]{1,32}$/.test(v)))) unsupported("Unsupported lib option.");
  if(has(opts,"plugins")&&(!Array.isArray(opts.plugins)||opts.plugins.length!==1||!record(opts.plugins[0])||Object.keys(opts.plugins[0]).length!==1||opts.plugins[0].name!=="next")) unsupported("Custom TypeScript plugins are unsupported.");
  if(has(opts,"baseUrl")&&!privatePath(opts.baseUrl)) unsupported("Only project-relative baseUrl is supported.");
  if(has(opts,"paths")){
    if(!record(opts.paths)||Object.keys(opts.paths).length>32) unsupported("Unsupported path aliases.");
    for(const [name, targets] of Object.entries(opts.paths)){
      if(!/^[@#][\w/-]*\*?$/.test(name)||name.split("/").includes("..")||
          !Array.isArray(targets)||targets.length!==1||!relativePattern(targets[0])||
          (name.includes("*")!==targets[0].includes("*"))||targets[0].split("*").length>2)
        unsupported("Only single-target, project-relative path aliases are supported.");
    }
  }
}

function postcssOptions(value,pkg,root,workspaceRoot) {
  keys(value,["plugins"],"postcss.config");
  if(!record(value.plugins)) unsupported("PostCSS plugins must be a literal object.");
  const names=Object.keys(value.plugins);
  if(!names.length) return false;
  if(names.join(",")==="tailwindcss,autoprefixer" && names.every(n=>record(value.plugins[n])&&!Object.keys(value.plugins[n]).length)) return "v3";
  if(names.length!==1||names[0]!=="@tailwindcss/postcss"||!record(value.plugins[names[0]])||Object.keys(value.plugins[names[0]]).length)
    unsupported("Custom PostCSS plugins are unsupported; use only standard Tailwind v4 with default options.");
  const deps={...pkg.dependencies,...pkg.devDependencies};
  if(!deps["tailwindcss"]||!deps["@tailwindcss/postcss"])
    unsupported("Tailwind and its PostCSS plugin must be explicit project dependencies.");
  for(const name of ["tailwindcss","@tailwindcss/postcss"]){
    let file;
    for(const path of [...new Set([root,workspaceRoot].filter(Boolean))]){
      try {
        createRequire(join(path,"package.json")).resolve(name);
        const candidate=join(path,"node_modules",name,"package.json");
        if(JSON.parse(readFileSync(candidate,"utf8")).name===name){file=candidate;break;}
      }catch{}
    }
    if(!file) unsupported("Tailwind v4 dependency missing: "+name);
    const version=JSON.parse(readFileSync(file,"utf8")).version;
    if(!/^4\./.test(version)) unsupported("Only installed Tailwind v4 is supported.");
  }
  return true;
}

const compilerKeys=["postcss","babel","tailwind","swc","browserslist"];
function checkInherited({inherited,ancestorManifests}){
  if(inherited.length)unsupported("Inherited compiler configuration outside the project is unsupported.");
  // Browserslist, in particular, may find config in an ancestor package.
  // Check only bounded manifest metadata; do not import or copy it.
  for(const parent of ancestorManifests){
    let pkg;
    try{pkg=JSON.parse(read(parent,"package.json"));}catch{unsupported("Cannot confirm inherited compiler configuration.");}
    if(!record(pkg)||compilerKeys.some(key=>has(pkg,key)))unsupported("Inherited package compiler configuration is unsupported.");
  }
}
function typeScriptPrerequisites(root,workspaceRoot){
  // Next dev otherwise offers/attempts to install missing TypeScript packages.
  // Its dependency check resolves each package manifest, then the legacy API
  // or declaration file. Match that lookup without loading package code.
  const base=[root,workspaceRoot].find(path=>existsSync(join(path,"node_modules/next/package.json")));
  if(!base)unsupported("TypeScript preview requires installed Next and compiler dependencies.");
  const dependencyRoot=realpathSync(join(base,"node_modules"));
  const req=createRequire(join(base,"package.json"));
  const inside=path=>{
    const rel=relative(dependencyRoot,path);
    return rel!==""&&rel!==".."&&!rel.startsWith(".."+sep)&&!isAbsolute(rel);
  };
  return [["typescript","lib/typescript.js"],["@types/react","index.d.ts"],["@types/node","index.d.ts"]].map(([name,entry])=>{
    try {
      const manifest=realpathSync(req.resolve(name+"/package.json"));
      const file=realpathSync(join(dirname(manifest),entry));
      const ms=statSync(manifest),st=statSync(file);
      if(inside(manifest)&&inside(file)&&ms.isFile()&&ms.size>0&&ms.size<=maxConfig&&st.isFile()&&st.size>0){
        const bytes=readFileSync(manifest),pkg=JSON.parse(bytes);
        if(pkg.name===name&&typeof pkg.version==="string")
          return [name,hash(bytes),String(st.dev),String(st.ino),st.size,st.mtimeMs,st.ctimeMs];
      }
    }catch{}
    unsupported("TypeScript preview requires an installed compatible compiler API and React/Node types. Missing or external "+name+"/"+entry);
  });
}
function reviewedDependency(root,workspaceRoot,name) {
  const candidates=new Set();
  for (const parent of new Set([root,workspaceRoot])){
    const modules=join(parent,"node_modules");
    if(!existsSync(join(modules,name,"package.json")))continue;
    const directory=join(realpathSync(modules),name);
    if(realpathSync(directory)!==directory)unsupported("Linked package outside the installed directory.");
    candidates.add(directory);
  }
  if(candidates.size!==1)unsupported("Expected a single installed copy of "+name);
  const [directory]=candidates;
  if(JSON.parse(read(directory,"package.json")).name!==name)unsupported("Unexpected package resolution.");
  return directory;
}

// Bound revalidation work. Transpiled packages are inputs only, never
// inserted into the authored-file registry or used as source destinations.
function recordPackage(directory,name,revisions,budget,path="",depth=0){
  if(depth>12)unsupported("Transpiled package is too deeply nested.");
  for(const part of readdirSync(join(directory,path)).sort()){
    if(++budget.count>512||part==="node_modules")unsupported("Unsupported nested or oversized transpiled package.");
    const file=join(path,part),st=lstatSync(join(directory,file));
    if(st.isDirectory())recordPackage(directory,name,revisions,budget,file,depth+1);
    else if(!st.isFile()||st.nlink!==1)unsupported("Linked transpiled package input.");
    else if(/\.(?:[mc]?[jt]sx?|json|css)$/i.test(file)){
      if((budget.bytes+=st.size)>2*1024*1024)unsupported("Transpiled package source limit exceeded.");
      revisions.push([name+"/"+file,hash(read(directory,file))]);
    }
  }
}
export function nextConfiguration(root,workspaceRoot=root) {
  const before=nextConfigStamp(root,workspaceRoot), entries=nextConfigEntries(root), {local,nested}=entries;
  checkInherited(entries);
  const profile=local.includes("quil.next.json")?staticModule(read(root,"quil.next.json"),"quil.next.json"): {};
  keys(profile,["publicEnv","allowProxy","ignoreEnvFiles","ephemeralAuthSecret"],"quil.next.json");
  for(const flag of ["allowProxy","ignoreEnvFiles","ephemeralAuthSecret"]) if(has(profile,flag)&&typeof profile[flag]!=="boolean")unsupported("Expected boolean "+flag);
  if(has(profile,"publicEnv")&&(!record(profile.publicEnv)||Object.entries(profile.publicEnv).some(([k,v])=>
    !/^NEXT_PUBLIC_[A-Z0-9_]+$/.test(k)||typeof v!=="string"||v.length>2048||/[\x00-\x1f$]/.test(v))))unsupported("Only literal public preview variables are allowed.");
  const hooks=[...local,...nested.map(n=>"src/"+n)].filter(n=>/^(?:src\/)?(?:proxy|middleware)\.[jt]s$/.test(n));
  if(hooks.length>1 || (hooks.length&&!profile.allowProxy) || nested.some(n=>!hooks.includes("src/"+n)))
    unsupported("Unsupported nested configuration or unapproved Next middleware/proxy.");
  const ignored=n=>n===".env.example" || (profile.ignoreEnvFiles && /^\.env(?:\.|$)/.test(n));
  const unknown=local.find(n=>!allowedNames.has(n)&&!hooks.includes(n)&&!ignored(n));
  if(unknown)unsupported("Unsupported Next configuration: "+unknown);
  for(const group of [nextNames,cssNames,jsNames]) if(local.filter(n=>group.has(n)).length>1)
    unsupported("Ambiguous duplicate Next configuration.");
  const manifest=read(root,"package.json");
  const pkg=JSON.parse(manifest);
  if(!record(pkg)) unsupported("Invalid package manifest.");
  if(compilerKeys.some(key=>has(pkg,key)))
    unsupported("Package-embedded compiler configuration is unsupported.");
  let options={}, tailwind=false;
  const files=[], revisions=[];
  let theme;
  for(const name of [...local,...hooks.filter(n=>n.startsWith("src/"))]) {
    if(ignored(name))continue;
    const text=read(root,name);
    revisions.push([name,hash(text)]);
    if(hooks.includes(name)||name==="quil.next.json")continue;
    const value=staticModule(text,name,pkg.type);
    if(nextNames.has(name)) options=nextOptions(value);
    else if(name==="tailwind.config.ts")theme=value;
    else if(jsNames.has(name)||name==="tsconfig.base.json"){
      if(name==="tsconfig.json"&&value.extends==="./tsconfig.base.json"&&local.includes("tsconfig.base.json"))delete value.extends;
      // A workspace may share compiler flags, never a new source boundary.
      // Only a base at the already granted dependency root may be flattened.
      const shared = relative(root,join(workspaceRoot,"tsconfig.base.json")).split(sep).join("/");
      if(name==="tsconfig.json" && typeof value.extends==="string" && /^@[a-z0-9_-]+\/[a-z0-9_-]+\/[a-z0-9_-]+\.json$/.test(value.extends)){
        const [scope,library,entry]=value.extends.split("/");
        const dependency=scope+"/"+library;
        if(!has({...pkg.dependencies,...pkg.devDependencies},dependency)) unsupported("Undeclared TypeScript preset.");
        const folder=reviewedDependency(root,workspaceRoot,dependency);
        revisions.push([dependency+"/package.json",hash(read(folder,"package.json"))]);
        const flags={};
        function inherit(file,depth){
          if(depth>3)unsupported("TypeScript preset chain too deep.");
          const text=read(folder,file);
          revisions.push([dependency+"/"+file,hash(text)]);
          const conf=staticModule(text,file);
          keys(conf,["$schema","extends","compilerOptions"],"preset");
          if(has(conf,"extends")){
            if(typeof conf.extends!=="string"||!/^\.\/[a-z0-9_-]+\.json$/.test(conf.extends))unsupported("External preset inheritance.");
            inherit(conf.extends.slice(2),depth+1);
          }
          const opts=conf.compilerOptions??{};
          tsOptions({compilerOptions:opts});
          if(has(opts,"paths")||has(opts,"baseUrl"))unsupported("Preset cannot redirect resolution.");
          Object.assign(flags,opts);
        }
        inherit(entry,0);
        delete value.extends;
        tsOptions(value);
        value.compilerOptions={...flags,...value.compilerOptions};
        files.push([name,JSON.stringify(value)]);
      }else if(name==="tsconfig.json" && workspaceRoot!==root && root.startsWith(workspaceRoot+sep) && value.extends===shared){
        const baseText=read(workspaceRoot,"tsconfig.base.json");
        const base=staticModule(baseText,"tsconfig.base.json");
        keys(base,["compilerOptions"],"shared tsconfig");
        tsOptions(base);
        if(["baseUrl","paths","plugins"].some(key=>has(base.compilerOptions??{},key)))
          unsupported("Shared compiler flags cannot redirect project resolution.");
        revisions.push([shared,hash(baseText)]);
        delete value.extends;
        tsOptions(value);
        value.compilerOptions={...base.compilerOptions,...value.compilerOptions};
        files.push([name,JSON.stringify(value)]);
      }else{
        tsOptions(value);files.push([name,text]);
      }
    }
    else {tailwind=postcssOptions(value,pkg,root,workspaceRoot);files.push([name,text]);}
  }
  const budget={bytes:0,count:0};
  for(const dep of options.transpilePackages??[]){
    if(!has({...pkg.dependencies,...pkg.devDependencies},dep))unsupported("Undeclared transpiled package.");
    const directory=reviewedDependency(root,workspaceRoot,dep);
    recordPackage(directory,dep,revisions,budget);
  }
  if(profile.publicEnv)options.env=profile.publicEnv;
  if(theme||tailwind==="v3"){
    if(!theme||tailwind!=="v3")unsupported("Tailwind 3 requires a reviewed config and standard PostCSS pair.");
    keys(theme,["content","theme","plugins","darkMode"],"tailwind.config.ts");
    if(!Array.isArray(theme.content)||!theme.content.length||theme.content.some(s=>typeof s!=="string"||
      !/^\.\/(?:app|src|pages|components)\/\*\*\/\*\.\{(?:js|ts|jsx|tsx|mdx)(?:,(?:js|ts|jsx|tsx|mdx))*\}$/.test(s)) ||
      !Array.isArray(theme.plugins)||theme.plugins.length>1||theme.plugins.some(p=>p!=="@tailwindcss/forms")||
      (has(theme,"darkMode")&&!["media","class"].includes(theme.darkMode)))unsupported("Unsupported Tailwind content or plugins.");
    const deps={...pkg.dependencies,...pkg.devDependencies};
    for(const [name,version] of [["tailwindcss","3."],["autoprefixer","10."],...theme.plugins.map(n=>[n,"0.5."])]){
      const base=[root,workspaceRoot].find(r=>existsSync(join(r,"node_modules",name,"package.json")));
      if(!base||!deps[name])unsupported("Missing Tailwind dependency: "+name);
      const installed=JSON.parse(readFileSync(join(base,"node_modules",name,"package.json"),"utf8"));
      if(installed.name!==name||!installed.version.startsWith(version))unsupported("Unsupported Tailwind dependency: "+name);
      revisions.push([name,installed.version]);
    }
    const {plugins,...data}=theme;
    files.push(["tailwind.config.ts","export default {..."+JSON.stringify(data)+",plugins:"+(plugins.length?'[require("@tailwindcss/forms")]':'[]')+"};"]);
  }
  const extras=[];
  if(tailwind===true){
    const deps={...pkg.dependencies,...pkg.devDependencies};
    for(const name of ["tw-animate-css","shadcn"]){
      if(!deps[name])continue;
      const path=[root,workspaceRoot].map(r=>join(r,"node_modules",name,"package.json")).find(p=>existsSync(p));
      if(!path)continue;
      const metadata=readFileSync(path,"utf8");
      if(JSON.parse(metadata).name!==name)unsupported("Unexpected stylesheet dependency.");
      revisions.push([name,hash(metadata)]);
      extras.push(name==="shadcn"?"shadcn/tailwind.css":name);
    }
  }
  const compiler=local.includes("tsconfig.json")?typeScriptPrerequisites(root,workspaceRoot):null;
  if(nextConfigStamp(root,workspaceRoot)!==before) unsupported("Configuration changed during review.");
  const signature=hash(JSON.stringify({manifest:hash(manifest),stamp:before,options,files,tailwind,revisions,compiler}));
  return {options,files,tailwind,signature,hooks,extras,ephemeralAuthSecret:profile.ephemeralAuthSecret===true};
}

export function assertNextConfiguration(root,configuration,workspaceRoot=root) {
  if(!configuration || typeof configuration.signature!=="string")
    throw Error("NEXT_CONFIG_CHANGED");
  try {
    const current=nextConfiguration(root,workspaceRoot);
    if(JSON.stringify(current.extras)!==JSON.stringify(configuration.extras) || current.ephemeralAuthSecret!==configuration.ephemeralAuthSecret || current.signature!==configuration.signature || current.tailwind!==configuration.tailwind ||
        JSON.stringify(current.options)!==JSON.stringify(configuration.options) ||
        JSON.stringify(current.files)!==JSON.stringify(configuration.files)) throw Error();
  } catch { throw Error("NEXT_CONFIG_CHANGED"); }
}

// Materialize only the reviewed compiler inputs. The Tailwind scanner's base
// is the mirror, not the child process cwd or the original project.
export function materializeNextConfiguration(dir,configuration) {
  checkInherited(nextConfigEntries(dir));
  for(const [name,text] of configuration.files) {
    if(!allowedNames.has(name)||nextNames.has(name)) unsupported("Unexpected preview configuration file.");
    if(configuration.tailwind==="v3"&&cssNames.has(name)){
      writeFileSync(join(dir,"postcss.config.cjs"),'module.exports={plugins:{tailwindcss:{config:'+JSON.stringify(join(dir,"tailwind.config.ts"))+'},autoprefixer:{}}};');
    } else if(configuration.tailwind&&cssNames.has(name)){
      writeFileSync(join(dir,"postcss.config.mjs"),"export default "+JSON.stringify({plugins:{"@tailwindcss/postcss":{base:dir}}})+";\n");
    } else writeFileSync(join(dir,name),text);
  }
}

// Tailwind's standard compiler supports executable plugin/config directives
// and arbitrary external source imports. Those are not this profile.
export function validateNextCss(text,configuration) {
  if(!configuration.tailwind)return;
  const root=postcss.parse(text);
  root.walkAtRules(rule=>{
    if(/^(?:config|plugin|source|reference)$/i.test(rule.name))
      unsupported("Custom Tailwind "+rule.name+" directives are unsupported.");
    if(rule.name.toLowerCase()==="import"){
      const match=/^(["'])([^"']+)\1$/.exec(rule.params);
      if(!match || configuration.tailwind==="v3" || !["tailwindcss",...(configuration.extras??[])].includes(match[2]))
        unsupported("Only reviewed Tailwind CSS imports are supported.");
    }
  });
}

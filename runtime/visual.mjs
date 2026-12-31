import { traverseFast } from "@babel/types";
// A plan targets one authored JSX slot. Scope narrowing requires a concrete
// render path. Never persist a DOM position, generated CSS class or route guess.
import { modulePatch } from "./module-edit.mjs";
import { applySpans } from "./transform.mjs";
import { compiledOwner, compiledSchema } from "./compiled.mjs";
import { layoutReport, matchesLayout } from "./layout-tools.mjs";
import { sizingIntent, sourceSizingAllowed } from "./sizing.mjs";
import { appearance } from "../src/engine/commands/appearance.mjs";
import { commandValueSchema,commandPropertySchema } from "../src/engine/commands/protocol.mjs";
import { SIZE_PROPERTIES, isSpacingProperty, isGap, cssKey, spacingEdits } from "../src/engine/commands/spacing.mjs";
import { parse } from "@babel/parser";
import traverse from "@babel/traverse";
import { z } from "zod";
import { hash } from "../src/engine/project/disk.ts";
import { resolveImport } from "../src/engine/project/analysis.ts";
import { openSources, marker } from "../dist/sites.mjs";
import { refuse } from "../src/engine/mapping/result.ts";
const walk = traverse.default ?? traverse;
const id = z.uuid(),
  digest = z.string().regex(/^[a-f0-9]{64}$/);
const ref = z.strictObject({ file: id, site: id, revision: digest });
const evidence = z.strictObject({
  // Legacy discrete proofs omitted this field; live non-padding commands require it.
  property: commandPropertySchema.optional(),
  spacingMode: z.literal("horizontal-ltr").optional(),
  gapOwner: z.strictObject({kind:z.enum(["flex","grid"]),children:z.int().min(2).max(64)}).optional(),
  compiled: compiledSchema,
  external: z.boolean(),
  styles: z.strictObject({
    sheet: z.strictObject({ file: id, revision: digest, local:z.string().regex(/^[A-Za-z_][\w-]*$/).max(160).optional() }).nullable(),
    inline: z.boolean(),
    conflict: z.boolean(),
  }),
  instance: id,
  document: id,
  generation: z.int().positive(),
  epoch: z.int().nonnegative(),
  routeInstance: id,
  state: z.int().nonnegative(),
  layout: z.int().nonnegative(),
  activation: z
    .strictObject({
      activation: z.int(),
      version: digest,
      id: z.string().max(128),
    })
    .nullable(),
  target: ref,
  parent: ref.nullable(),
  index: z.int().nonnegative(),
  siblings: z.int().positive(),
  pageValues: z.array(z.int().min(0).max(10000)).min(2).max(64).optional(),
  parentCount: z.int().nonnegative(),
  count: z.int().positive(),
  tag: z.string().max(64),
  current: z.string().max(appearance.TEXT_LIMIT),
  specified: z.string().max(64).nullable(),
  viewport: z.int().positive(),
  viewportHeight:z.int().positive(),
  activeStates:z.array(z.enum(["hover","focus","focus-visible","active","disabled"])).max(5),
  interactionPreview:z.strictObject({kind:z.enum(["hover","focus","focus-visible","active","disabled"]),
    token:id,file:id,revision:digest,authored:z.boolean()}).nullable().optional(),
}).refine(v=>isGap(v.property)===!!v.gapOwner && isSpacingProperty(v.property)===!!v.spacingMode&&(appearance.isTyped(v.property)?appearance.validCommandValue(v.property,v.current):v.current.length<=64));
// Private layout controls are never part of the agent's public layout report.
export const projectedControls = z.strictObject({
  route:z.string().max(2048),
  targetBox:z.array(z.number().finite().min(-1e9).max(1e9)).length(4),
  index:z.int().min(0).max(64),
  peers:z.array(z.strictObject({
    tag:z.string().max(64), owner:id.nullable(), ordinal:z.int().min(-1),
    box:z.array(z.number().finite().min(-1e9).max(1e9)).length(4),
  })).max(64),
});
export const visualPreflightSchema=z.strictObject({
  controls:projectedControls.optional(),
  proof:evidence,
  report:layoutReport,
  snapshot:z.string().min(1).max(120000),
  dependencies:z.array(z.strictObject({file:id,revision:digest})).min(1).max(512)
    .refine(d=>new Set(d.map(x=>x.file)).size===d.length),
});
export function matchesCommandProperty(proof, property) {
  return !!proof && (proof.property === undefined ? property === "padding" : proof.property === property);
}
export function matchesVisualPreflight(result,query){
  const proof=result.proof,report=result.report;
  return (proof.property === undefined || proof.property === query.layout?.property) &&
    proof.instance===query.instance &&
    matchesLayout(report,{...query,tool:"assess_layout_change"}) &&
    report.routeInstance===proof.routeInstance && report.state===proof.state &&
    report.layout===proof.layout &&
    (report.interactionPreview??null)===(proof.interactionPreview?.kind??null) &&
    report.viewport.width===proof.viewport &&
    report.viewport.height===proof.viewportHeight;
}
export function layoutWriteRefusal(report,proof,property,value,strategy) {
  const intent=sizingIntent(property,value,strategy);
  if(!intent)return "INVALID_INPUT";
  const c=report.constraints[0], a=report.assessment;
  if(report.instance!==proof.instance||report.routeInstance!==proof.routeInstance||
     report.layout!==proof.layout||report.state!==proof.state||
     report.viewport.width!==proof.viewport||report.viewport.height!==proof.viewportHeight||
     report.proposal?.property!==property||report.proposal?.value!==(value??null)||
     report.proposal?.strategy!==intent.mode) return "STALE_TARGET";
  if(a?.issues.includes("inactive"))return "UNVERIFIED";
  if(appearance.isText(property)){
    if(!matchesCommandProperty(proof,property)||!appearance.validText(proof.current)||report.constraints.length!==1||c?.property!==property||
      report.confidence==="unstable"||report.confidence==="approximate"||report.identity==="uncertain"||a?.measurement!=="simulated"||a.measured===null||
      a.issues.includes("unverified")||a.issues.includes("incomplete")||!appearance.validText(a.textValue)||a.appliedCss!==null)return "UNVERIFIED";
    return a.textValue!==value||a.issues.some(i=>["clamped","overflow-x","overflow-y"].includes(i))?"UNSAFE_LAYOUT":null;
  }
  if(appearance.isAppearance(property)){
    if(!matchesCommandProperty(proof,property)||!appearance.validAppearance(property,proof.current)||report.constraints.length!==1||c?.property!==property||
      report.confidence==="unstable"||report.confidence==="approximate"||report.identity==="uncertain"||a?.measurement!=="simulated"||a.measured===null||
      a.issues.includes("unverified")||a.issues.includes("incomplete")||!appearance.validAppearance(property,a.appearance)||typeof a.appearanceMoved!=="boolean")return "UNVERIFIED";
    const aligns=["text-align","justify-self","align-self","align-items","justify-content"].includes(property);
    const paint=["color","background-color","border-color","border-style","opacity"].includes(property);
    if(property==="justify-self"&&report.parentLayout!=="grid"||property==="align-self"&&!(report.parentLayout==="grid"||report.parentLayout==="flex"&&report.flex?.wrap==="nowrap"))return "UNSUPPORTED";
    return a.appearance!==value||a.appliedCss!==value||a.issues.some(i=>["clamped","overflow-x","overflow-y"].includes(i))||
      (aligns&&proof.current!==value&&!a.appearanceMoved)||((aligns||paint)&&(a.moved!==0||Math.abs(a.measured-report.box.width)>0.5||a.issues.includes("reflow")))?"UNSAFE_LAYOUT":null;
  }
  if(isGap(property)&&(!proof.gapOwner||!report.gapOwner||proof.gapOwner.kind!==report.gapOwner.kind||
    proof.gapOwner.children!==report.gapOwner.children||a?.gapResized===undefined||a?.gapMoved===undefined))return "UNVERIFIED";
  if(isGap(property)&&(a.gapResized!==0||(proof.current!==value+"px"&&!a.gapMoved)))return "UNSAFE_LAYOUT";
  if(c?.basis==="unsupported"||report.confidence==="unstable"||report.confidence==="approximate"||
     report.identity==="uncertain"||a?.measurement!=="simulated"||a.measured===null||
     a.issues.includes("unverified"))return "UNVERIFIED";
  if(intent.mode!=="fixed"&&a.appliedCss!==intent.css)return "UNVERIFIED";
  if((c.basis==="bounded"&&(a.measured<c.min-0.5||a.measured>c.max+0.5))||
     (intent.mode==="fixed"&&Math.abs(a.measured-value)>0.5)||
     a.issues.some(i=>["clamped","overflow-x","overflow-y"].includes(i)))
    return "UNSAFE_LAYOUT";
  if(a.issues.includes("incomplete")&&c.basis!=="dynamic")return "UNVERIFIED";
  return null;
}

const fields = {
  width: "width",
  height: "height",
  padding: "padding",
  "border-radius": "borderRadius",
  "padding-top":"paddingTop","padding-right":"paddingRight","padding-bottom":"paddingBottom","padding-left":"paddingLeft",
  "padding-inline":"paddingInline","padding-block":"paddingBlock",gap:"gap","row-gap":"rowGap","column-gap":"columnGap",
};
const request = z.strictObject({
  proof: evidence,
  context: z
    .union([
      z.strictObject({
        kind: z.enum([
          "base",
          "hover",
          "focus",
          "focus-visible",
          "active",
          "disabled",
        ]),
      }),
      z.strictObject({
        kind: z.literal("media"),
        edge: z.enum(["min", "max"]),
        px: z.int().min(1).max(9999),
      }),
    ])
    .default({ kind: "base" }),
  property: commandPropertySchema,
  value: commandValueSchema.optional(),
  strategy: z.enum(["fixed","relative","fill","hug","auto"]).optional(),
  commit: z
    .strictObject({ ticket: id, scope: z.enum(["instance", "page", "global"]), sharedState:z.string().min(1).max(64).optional() })
    .optional(),
});
const stale = () =>
  refuse("STALE_TARGET", "The design changed. Check the selection again.");
const unsupported = () =>
  refuse(
    "UNSUPPORTED",
    "This element needs a separate style before it can be changed safely.",
  );
function ast(source) {
  return parse(source.text, {
    sourceType: "module",
    plugins: ["jsx", ...(/\.tsx?$/.test(source.file) ? ["typescript"] : [])],
  });
}
// Read-only NodePaths for recently inspected revisions. A revision alone
// cannot establish that the caller supplied the corresponding source.
const lookupPools = new WeakMap();
const standalone = {}; // bounded fallback for legacy callers without a project lease
// Budget for both source and retained Babel paths. Under pressure trim
// before looking up the next entry, including on a hit.
function trimLookups(pool) {
  const lookups = pool.entries;
  const tight = pool.standalone || process.memoryUsage().heapUsed > 256 * 1024 * 1024;
  while (pool.retained > (tight ? 320000 : 2400000) || lookups.size > (tight ? 4 : 24)) {
    const oldest = lookups.keys().next().value;
    pool.retained -= lookups.get(oldest).weight;
    lookups.delete(oldest);
  }
}
export function locate(source, site, scope = standalone) {
  let pool = lookupPools.get(scope);
  if (!pool) {
    pool = {entries:new Map(), retained:0, standalone:scope === standalone};
    lookupPools.set(scope, pool);
  }
  const lookups = pool.entries;
  const key = JSON.stringify([source.file, source.revision]);
  trimLookups(pool);
  const prior = lookups.get(key);
  if (prior && prior.text === source.text) {
    lookups.delete(key);
    lookups.set(key, prior);
    return prior.paths.get(site) ?? stale();
  }
  let found;
  const paths = new Map();
  walk(ast(source), {
    JSXOpeningElement(path) {
      const id = marker(source, path.node.start);
      if (id === site) found = path;
      if (paths.size <= 5000) paths.set(id, path);
    },
  });
  if (!found) stale();
  if (paths.size <= 5000 && source.text.length <= 131072) {
    if (prior) {
      lookups.delete(key);
      pool.retained -= prior.weight;
    }
    const weight = source.text.length + paths.size * 160;
    lookups.set(key, { text: source.text, paths, weight });
    pool.retained += weight;
    trimLookups(pool);
  }
  return found;
}
const attr = (node, name) => node.attributes.find((a) => a.name?.name === name);
const safe = (node) =>
  !node.attributes.some((a) => a.type === "JSXSpreadAttribute") &&
  new Set(node.attributes.map((a) => a.name?.name)).size ===
    node.attributes.length;
function overlaps(obj, key) {
  return obj.properties.some((p) => {
    const k = p.key?.name ?? p.key?.value;
    return (
      k === "all" ||
      (key === "padding" && /^padding[A-Z-]/.test(k)) ||
      (key === "borderRadius" && /^border.+(?:Radius|-radius)$/.test(k)) ||
      (["height", "width"].includes(key) && /^(inlineSize|blockSize)$/.test(k))
    );
  });
}
// New spacing controls never create an inline override. Every changed
// physical slot is owned by one existing literal declaration.
function existingSpacing(node, property, value, source, current) {
  if(!safe(node))return null;
  const obj=attr(node,"style")?.value?.expression;
  if(obj?.type!=="ObjectExpression"||obj.properties.length>128||obj.properties.some(p=>p.type!=="ObjectProperty"||p.computed||p.shorthand))return null;
  const keys=obj.properties.map(p=>p.key.name??p.key.value);
  if(keys.some(k=>typeof k!=="string"||["__proto__","constructor","prototype"].includes(k))||new Set(keys.map(cssKey)).size!==keys.length)return null;
  const declarations=obj.properties.map(p=>{
    const key=cssKey(p.key.name??p.key.value),v=p.value;
    const raw=v.type==="NumericLiteral"&&Number.isSafeInteger(v.value)&&v.value>=0?v.value+"px":
      v.type==="StringLiteral"?v.value:null;
    return {key,raw,unsafe:raw===null,node:v};
  });
  const edits=spacingEdits(property,declarations,value);
  if(!edits||edits.some(e=>e.selectedBefore.some(n=>n+"px"!==current)))return null;
  return edits.map(({declaration,css,changed})=>{
    const v=declaration.node, original=source.text.slice(v.start,v.end);
    const literal=!changed?original:v.type==="NumericLiteral"&&/^\d+px$/.test(css)?String(Number.parseInt(css,10)):JSON.stringify(css);
    return {start:v.start,end:v.end,render:()=>literal};
  });
}
// Existing direct literal only. A computed/inherited value is never
// permission to introduce an override or rewrite a shorthand.
function existingAppearance(node,property,value,current) {
  if(!safe(node))return null;
  const obj=attr(node,"style")?.value?.expression;
  if(obj?.type!=="ObjectExpression"||obj.properties.length>128||obj.properties.some(p=>p.type!=="ObjectProperty"||p.computed||p.shorthand))return null;
  const keys=obj.properties.map(p=>p.key.name??p.key.value);
  if(keys.some(k=>typeof k!=="string"||["__proto__","constructor","prototype"].includes(k))||new Set(keys.map(cssKey)).size!==keys.length)return null;
  const relevant=obj.properties.filter(p=>appearance.related(property,cssKey(p.key.name??p.key.value)));
  if(relevant.length!==1||cssKey(relevant[0].key.name??relevant[0].key.value)!==property)return null;
  const literal=relevant[0].value,numeric=literal.type==="NumericLiteral";
  if(!numeric&&literal.type!=="StringLiteral")return null;
  if(appearance.sourceValue(property,literal.value,numeric)!==current)return null;
  const replacement=appearance.jsxValue(property,value,numeric);
  if(replacement===null)return null;
  return {start:literal.start,end:literal.end,render:()=>replacement};
}
function style(node, key, intent) {
  if (!safe(node)) return;
  const expression=(v)=>typeof v==="string"?v:intent?.jsx??String(v);
  const a = attr(node, "style");
  if (!a)
    return {
      start: node.name.end,
      end: node.name.end,
      render: (v) => " style={{" + key + ": " + expression(v) + "}}",
    };
  const obj = a.value?.expression;
  if (
    obj?.type !== "ObjectExpression" ||
    obj.properties.some(
      (p) => p.type !== "ObjectProperty" || p.computed || p.shorthand,
    )
  )
    return;
  if (overlaps(obj, key)) return;
  const matches = obj.properties.filter(
    (p) => (p.key.name ?? p.key.value) === key,
  );
  if (!matches.length)
    return {
      start: obj.start + 1,
      end: obj.start + 1,
      render: (v) => key + ": " + expression(v) + ", ",
    };
  const value = matches[0].value;
  if (
    matches.length !== 1 ||
    !(
      (value.type === "NumericLiteral" && Number.isFinite(value.value) && value.value>=0) ||
      (value.type === "StringLiteral" &&
        sourceSizingAllowed(value.value,intent??{explicit:false},key))
    )
  )
    return;
  return { start: value.start, end: value.end,
    render: (v) => typeof v==="string"?v:
      value.type==="StringLiteral"?JSON.stringify(intent?.css??v+"px"):expression(v) };
}
export function root(path, source, depth = 0) {
  if (depth > 8) return false;
  // A page entry or a literal React render may be evaluated once per page.
  // Loops, callbacks and reusable parent components cannot prove isolation.
  const fn = path.getFunctionParent();
  if (fn) {
    if (
      !/^(src\/)?(app\/(.*\/)?page|pages\/(?!_|api\/).+)\.[jt]sx?$/.test(
        source.file,
      ) ||
      !fn.parentPath.isExportDefaultDeclaration()
    ) {
      if (
        !fn.isFunctionDeclaration() ||
        !fn.parentPath.isProgram() ||
        !fn.node.id
      )
        return false;
      const b = fn.parentPath.scope.getBinding(fn.node.id.name);
      if (
        !b?.constant ||
        b.referencePaths.length !== 1 ||
        !b.referencePaths[0].parentPath.isJSXOpeningElement() ||
        !root(b.referencePaths[0].parentPath, source, depth + 1)
      )
        return false;
    }
  } else {
    const render = path.findParent(
      (p) =>
        p.isCallExpression() &&
        p.node.callee.property?.name === "render" &&
        p.parentPath.isExpressionStatement() &&
        p.parentPath.parentPath.isProgram(),
    );
    const factory = render?.node.callee.object;
    if (
      factory?.type !== "CallExpression" ||
      factory.callee.type !== "Identifier"
    )
      return false;
    const b = render.scope.getBinding(factory.callee.name);
    if (
      !b?.path.isImportSpecifier() ||
      b.path.node.imported.name !== "createRoot" ||
      b.path.parentPath.node.source.value !== "react-dom/client"
    )
      return false;
  }
  for (let p = path.parentPath; p && p !== fn; p = p.parentPath) {
    if (
      p.isLoop() ||
      (p !== path.parentPath &&
        p.isJSXElement() &&
        /^[A-Z]/.test(p.node.openingElement.name.name ?? ""))
    )
      return false;
  }
  return true;
}
function forwarding(path, key) {
  const fn = path.getFunctionParent();
  if (
    !fn?.isFunctionDeclaration() ||
    !fn.node.id ||
    fn.node.params.length !== 1 ||
    !safe(path.node)
  )
    return;
  // Sibling correspondence requires one unconditional native root per call.
  if (fn.node.async || fn.node.generator || !/^[a-z]/.test(path.node.name.name))
    return;
  const statements = fn.node.body.body;
  if (
    statements.length !== 1 ||
    statements[0].type !== "ReturnStatement" ||
    statements[0].argument !== path.parentPath.node
  )
    return;
  const param = fn.node.params[0];
  if (param.type !== "ObjectPattern") return;
  const direct = attr(path.node, "style")?.value?.expression;
  if (direct?.type === "Identifier" && !attr(path.node, "className")) {
    const input = param.properties.find(
      (p) =>
        p.type === "ObjectProperty" && !p.computed && p.key.name === "style",
    );
    const binding = fn.scope.getBinding(direct.name);
    if (
      input?.value.type === "Identifier" &&
      input.value.name === direct.name &&
      binding?.constant &&
      binding.referencePaths.length === 1 &&
      binding.referencePaths[0].node === direct
    )
      return { name: fn.node.id.name, fn, styleInput: true };
    return;
  }
  const field = param.properties.find(
    (p) => p.type === "ObjectProperty" && !p.computed && p.key.name === key,
  );
  if (!field) return;
  const assignment = field.value;
  const variable =
    assignment.type === "AssignmentPattern" ? assignment.left : assignment;
  if (variable.type !== "Identifier") return;
  const object = attr(path.node, "style")?.value?.expression;
  if (
    object?.type !== "ObjectExpression" ||
    object.properties.some((p) => p.computed || p.type !== "ObjectProperty")
  )
    return;
  if (overlaps(object, key)) return;
  const props = object.properties.filter(
    (p) => p.key.name === key || p.key.value === key,
  );
  const binding = fn.scope.getBinding(variable.name);
  if (
    props.length !== 1 ||
    !binding?.constant ||
    binding.referencePaths.length !== 1 ||
    binding.referencePaths[0].node !== props[0].value
  )
    return;
  const def =
    assignment.type === "AssignmentPattern" &&
    assignment.right.type === "NumericLiteral"
      ? assignment.right
      : null;
  return { name: fn.node.id.name, fn, def };
}
function calls(container, source, component, owner, files) {
  const list = [];
  for (const child of container.get("children")) {
    if (child.isJSXText()) continue;
    if (!child.isJSXElement()) return [];
    const node = child.node.openingElement;
    const name = node.name.name;
    if (!name || !/^[A-Z]/.test(name)) return [];
    const b = child.scope.getBinding(name);
    if (!b || b.constantViolations.length) return [];
    if (source.file === owner.file) {
      if (b.path.node.start !== component.fn.node.start) return [];
    } else {
      const decl = b.path.parentPath;
      if (
        !b.path.isImportSpecifier() ||
        b.path.node.imported.name !== component.name ||
        !decl.isImportDeclaration() ||
        !decl.node.source.value.startsWith(".") ||
        !component.fn.parentPath.isExportNamedDeclaration()
      )
        return [];
      const resolved = resolveImport(
        source.file,
        decl.node.source.value,
        files,
      );
      if (resolved.length !== 1 || resolved[0] !== owner.file) return [];
    }
    list.push(node);
  }
  return list;
}
function prop(node, key) {
  if (!safe(node)) return;
  const old = attr(node, key);
  if (!old)
    return {
      start: node.name.end,
      end: node.name.end,
      render: (v) => " " + key + "={" + v + "}",
    };
  const n = old.value?.expression;
  if (n?.type === "NumericLiteral")
    return { start: n.start, end: n.end, render: String };
}
// For a local zero-argument component we can introduce an optional size
// input atomically with its use. Reject exports, types, forwarding, callbacks,
// existing overrides and anything except a single static host return.
function localInput(path, owner, proof, key, add, scope) {
  if (
    !proof.parent ||
    proof.parent.file !== proof.target.file ||
    proof.parentCount !== 1 ||
    !/\.jsx?$/.test(owner.file) ||
    !style(path.node, key)
  )
    return;
  const fn = path.getFunctionParent();
  if (
    !fn?.isFunctionDeclaration() ||
    !fn.parentPath.isProgram() ||
    fn.node.async ||
    fn.node.generator ||
    fn.node.params.length ||
    fn.node.body.body.length !== 1 ||
    fn.node.body.body[0].type !== "ReturnStatement" ||
    fn.node.body.body[0].argument !== path.parentPath.node
  )
    return;
  const name = fn.node.id?.name;
  if (
    !name ||
    !/^[A-Z][A-Za-z0-9_]*$/.test(name) ||
    !new RegExp("^function +" + name + "\\s*\\(\\s*\\)\\s*$").test(
      owner.text.slice(fn.node.start, fn.node.body.start),
    )
  )
    return;
  const binding = fn.parentPath.scope.getBinding(name);
  if (
    !binding?.constant ||
    !binding.referencePaths.every(
      (ref) =>
        ref.parentPath.isJSXOpeningElement() &&
        ref.parentPath.node.selfClosing &&
        safe(ref.parentPath.node) &&
        !attr(ref.parentPath.node, key),
    )
  )
    return;
  const container = locate(owner, proof.parent.site, scope);
  if (!root(container, owner)) return;
  const list = calls(
    container.parentPath,
    owner,
    { name, fn },
    owner,
    new Set(),
  );
  if (list.length !== proof.siblings || !list[proof.index]) return;
  const at = owner.text.indexOf("(", fn.node.id.end) + 1;
  const patch = style(path.node, key);
  const existing = owner.text.slice(patch.start, patch.end);
  const base = [
    {
      start: at,
      end: at,
      render: () =>
        "{" + key + ": quilSize" + (existing ? " = " + existing : "") + "}",
    },
    {
      ...patch,
      render: () => patch.render("quilSize"),
    },
  ];
  if (fn.scope.hasBinding("quilSize") || fn.scope.hasGlobal("quilSize")) return;
  add("instance", owner, [...base, prop(list[proof.index], key)]);
  if (
    list.length > 1 &&
    list.length === proof.count &&
    container.node.name.name === "main"
  )
    add("page", owner, [...base, ...list.map((n) => prop(n, key))]);
}
function externalCall(path, sheet) {
  const children = path.parentPath
    .get("children")
    .filter((c) => !c.isJSXText() || c.node.value.trim());
  if (children.length !== 1 || !children[0].isJSXElement()) unsupported();
  const child = children[0].get("openingElement");
  const name = child.node.name.name;
  const binding = name && child.scope.getBinding(name);
  if (
    !binding ||
    binding.constantViolations.length ||
    !(
      binding.path.isImportSpecifier() ||
      binding.path.isImportDefaultSpecifier()
    ) ||
    !/^(?:@[a-z0-9_-]+\/)?[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/i.test(
      binding.path.parentPath.node.source.value,
    ) ||
    (!sheet &&
      (binding.path.parentPath.node.source.value !== "lucide-react" ||
        !binding.path.isImportSpecifier())) ||
    !/^[A-Z]/.test(name) ||
    !safe(child.node) ||
    !child.node.selfClosing
  )
    unsupported();
  return child;
}
// A literal text command may never convert an expression into its current
// value. Preserve native JSXText syntax, including the original entity bytes
// on cancellation/no-op and exact inverses. No prop, class or nested markup
// is modified. Reject generated/conditional/repeated target syntax.
// A registered fixture alone says nothing about ownership. Narrow only
// direct JSX returned by an exact discriminator guard in this function.
function stateBranch(path, id) {
  if (!id) return false;
  let node = path.parentPath;
  while (node?.isJSXElement()) node = node.parentPath;
  if (!node?.isReturnStatement()) return false;
  if (node.parentPath.isBlockStatement()) node = node.parentPath;
  const guard = node.parentPath;
  if (!guard?.isIfStatement() || node.key !== "consequent") return false;
  const test = guard.node.test;
  if (test.type !== "BinaryExpression" || test.operator !== "===" ||
      test.left.type !== "Identifier" || test.right.type !== "StringLiteral" ||
      test.right.value !== id) return false;
  const binding = guard.scope.getBinding(test.left.name);
  return binding?.kind === "param" && binding.constant &&
    binding.scope.path === guard.getFunctionParent();
}
function literalTextChild(path,source,scenario) {
  if(!path||!path.isJSXOpeningElement()||!safe(path.node)||!appearance.textTag(path.node.name.name))return null;
  const element=path.parentPath;
  if(!element.isJSXElement()||element.node.children.length!==1)return null;
  let child=element.node.children[0];
  if(child.type!=="JSXText")return null;
  let raw=source.text.slice(child.start,child.end);
  // JSX drops indentation around a single text line. Keep that whitespace
  // byte-for-byte and refuse multiple content lines or embedded tabs.
  if(/[\r\n]/.test(raw)){
    const match=/^([ \t]*\r?\n[ \t]*)([^\r\n\t]+?)([ \t]*\r?\n[ \t]*)$/.exec(raw);
    if(!match)return null;
    const value=child.value.replace(/^[ \t]*\r?\n[ \t]*/,"").replace(/[ \t]*\r?\n[ \t]*$/,"");
    child={...child,start:child.start+match[1].length,end:child.end-match[3].length,value};
    raw=match[2];
  }
  if(!appearance.validText(child.value)||!raw||/[\r\n\t]/.test(raw))return null;
  const fn=path.getFunctionParent();
  if(fn){
    const parent=fn.parentPath;
    const direct=fn.isFunctionDeclaration()&&(parent.isProgram()||parent.isExportDefaultDeclaration()||parent.isExportNamedDeclaration());
    const variable=(fn.isArrowFunctionExpression()||fn.isFunctionExpression())&&parent.isVariableDeclarator()&&
      parent.parentPath.isVariableDeclaration()&&(parent.parentPath.parentPath.isProgram()||parent.parentPath.parentPath.isExportNamedDeclaration());
    if(fn.node.async||fn.node.generator||!direct&&!variable)return null;
  }
  for(let p=element;p&&p!==fn;p=p.parentPath){
    if(p.isIfStatement()&&stateBranch(path,scenario)&&p===element.findParent(x=>x.isIfStatement()))continue;
    if(p.isJSXExpressionContainer()||p.isConditionalExpression()||p.isLogicalExpression()||p.isLoop()||p.isIfStatement()||p.isSwitchStatement()||p.isTryStatement())return null;
    if(p.isJSXElement()){
      const opening=p.node.openingElement;
      if(!safe(opening)||opening.name.type!=="JSXIdentifier"||!/^[a-z]/.test(opening.name.name)||
        opening.attributes.some(a=>appearance.textProtectedAttribute(a.name?.name)||p===element&&["aria-label","aria-labelledby"].includes(a.name?.name)))return null;
    }
  }
  return {child,raw};
}
// Only an active command may reuse a direct numeric JSX edit. Cache the
// validated direct-edit strategy, never a rendered replacement, proof or permission.
const gestures = new WeakMap();
function choices(lease, project, proof, property, value, context, intent, unchanged = false, gesture) {
  const fixed=intent.mode==="fixed";
  // A number-only public prop cannot be widened to CSS strings without a
  // proven component contract. Explicit non-pixel edits use supported CSS.
  if(!fixed&&proof.external&&!proof.styles.sheet)unsupported();
  const key = fields[property];
  const visual=appearance.isAppearance(property),textEdit=appearance.isText(property);
  if(textEdit&&(context.kind!=="base"||proof.interactionPreview||proof.external||proof.count!==1||!matchesCommandProperty(proof,property)||!appearance.validText(proof.current)))unsupported();
  if(visual&&(proof.external||context.kind!=="base"||proof.interactionPreview||!matchesCommandProperty(proof,property)||!appearance.validAppearance(property,proof.current)))unsupported();
  const [owner, parent = owner] = project.sources;
  const direct = gesture && unchanged && fixed && !intent.explicit &&
    ["width","height","padding","border-radius"].includes(property) &&
    !proof.compiled && !proof.styles.sheet && !proof.activation && !proof.external &&
    !proof.interactionPreview && context.kind === "base" && proof.count === 1;
  const signature = direct && JSON.stringify([lease.root, lease.projectId, lease.generation, owner.file, owner.revision, property, proof]);
  const previous = direct && gestures.get(gesture);
  const reuse = previous && previous.signature === signature && previous.text === owner.text;
  const anchor = locate(owner, proof.target.site, lease.analysisScope);
  if (
    proof.external &&
    (proof.parent?.site !== proof.target.site ||
      proof.parent.file !== proof.target.file ||
      proof.siblings !== 1 ||
      proof.index !== 0)
  )
    unsupported();
  const path = proof.external
    ? externalCall(anchor, proof.styles.sheet)
    : anchor;
  if (
    proof.external &&
    !proof.styles.sheet &&
    (proof.tag !== "svg" ||
      proof.parent?.site !== proof.target.site ||
      !["width", "height"].includes(key))
  )
    unsupported();
  if (
    path.node.name.name !== proof.tag &&
    !/^[A-Z]/.test(path.node.name.name ?? "")
  )
    stale();
  if(visual&&path.node.name.name!==proof.tag)unsupported();
  const options = new Map();
  function add(scope, source, patches, pageIndices) {
    if (!patches.length || patches.some((p) => !p)) return;
    const spans = patches.map(p => ({
      start:p.start,end:p.end,expected:source.text.slice(p.start,p.end),replacement:p.render(value),
    }));
    const text = applySpans(source.text,spans);
    if (text === source.text && !unchanged) return;
    const parsed = (source.file.endsWith(".css") || (textEdit && source === owner)) ? undefined : ast({ ...source, text });
    // All supported rewrites preserve JSX opening order. Recompute the
    // marker against the new revision before saving. No DOM index is reused.
    let site = proof.target.site;
    if (source === owner) {
      const next = { ...source, text, revision: hash(text) };
      const start = anchor.node.start;
      const offset = spans
        .filter((p) => p.end <= start)
        .reduce((n, p) => n + p.replacement.length - (p.end - p.start), 0);
      site = marker(next, start + offset);
      // The new marker is derived from this exact offset. Avoid building
      // scopes and hashing every JSX site for each transient pointer value.
      if (textEdit) {
        if (literalTextChild(locate(next, site, lease.analysisScope),next,proof.activation?.id)?.child.value !== value)
          refuse("INVALID_PATCH","The proposed text did not parse as the exact literal copy.");
      } else {
        let opening;
        traverseFast(parsed, node => {
          if (node.type === "JSXOpeningElement" && node.start === start + offset)
            opening = node;
        });
        if (!opening) stale();
      }
    }
    if (proof.activation) {
      const isolated = source === owner && proof.count === 1 && !proof.external &&
        !proof.compiled && !proof.styles.sheet && !pageIndices &&
        stateBranch(path, proof.activation.id) &&
        spans.every(s=>s.start>=path.node.start && s.end<=path.parentPath.node.end);
      // Never offer an instance/page edit as isolated based on DOM counts.
      if (isolated) scope = "instance";
      else if (scope !== "global") {
        if (scope !== "instance" || !root(path,owner) || source !== owner || options.has("global")) return;
        scope = "global";
      }
    }
    options.set(scope, { source, text, site, pageIndices });
  }
  if (reuse) {
    // Revalidate and parse the replacement for this value in add().
    add("instance", owner, [style(path.node, key, intent)]);
    return options;
  }
  if(textEdit){
    if(path.node.name.name!==proof.tag||proof.siblings!==1)return options;
    const literal=literalTextChild(path,owner,proof.activation?.id);
    if(!literal||literal.child.value!==proof.current)return options;
    const replacement=value===proof.current?literal.raw:appearance.escapeText(value);
    if(replacement===null)return options;
    add(root(path,owner)?"instance":"global",owner,[{start:literal.child.start,end:literal.child.end,render:()=>replacement}]);
    return options;
  }
  const { sheet, inline, conflict } = proof.styles;
  if(isSpacingProperty(property)&&(proof.spacingMode!=="horizontal-ltr"||(isGap(property)&&!proof.gapOwner)))return options;
  if(proof.interactionPreview && (context.kind!==proof.interactionPreview.kind ||
    sheet?.file!==proof.interactionPreview.file || sheet.revision!==proof.interactionPreview.revision))
    refuse("UNVERIFIED","Clear the interaction preview or edit its matching CSS rule.","Preview the intended rule again.","layout");
  if (sheet) {
    if (inline || conflict || !safe(path.node) || ((visual||isSpacingProperty(property))&&context.kind!=="base")) unsupported();
    const source = project.sources.find(
      (s) =>
        s.file.endsWith(".module.css") &&
        lease.resolve(s.file).file === sheet.file,
    );
    const text = modulePatch(owner, path, source, property, context, value, proof, intent);
    if (text !== source.text || unchanged) options.set("global", { source, text });
    return options;
  }
  if (context.kind !== "base")
    refuse(
      "UNSUPPORTED",
      "Choose a direct CSS Module class to edit this state or breakpoint.",
    );
  if(visual){
    if(conflict||!inline||!safe(path.node)||!/^[a-z]/.test(path.node.name.name??"")||
      (attr(path.node,"className")&&attr(path.node,"className").value?.type!=="StringLiteral"))return options;
    const patch=existingAppearance(path.node,property,value,proof.current);
    if(patch)add(proof.count===1&&root(path,owner)?"instance":"global",owner,[patch]);
    return options;
  }
  if (isSpacingProperty(property)) {
    if (context.kind!=="base"||proof.external||conflict||!inline||!fixed||
        !/^[a-z]/.test(path.node.name.name??"")||!safe(path.node)||
        (attr(path.node,"className")&&attr(path.node,"className").value?.type!=="StringLiteral"))return options;
    const patches=existingSpacing(path.node,property,value,owner,proof.current);
    if(!patches)return options;
    add(proof.count===1&&root(path,owner)?"instance":"global",owner,patches);
    return options;
  }
  if (!proof.external && key === "width" && proof.compiled) {
    const signal = proof.compiled;
    const patch = compiledOwner(
      signal,
      owner,
      path,
      project.sources,
      proof.current,
      intent,
      proof.specified,
    );
    const isolated =
      patch.syntax === "tailwind" && proof.count === 1 && root(path, owner);
    add(isolated ? "instance" : "global", patch.source, [patch]);
    return options;
  }
  if (conflict && !inline)
    refuse(
      "AMBIGUOUS_SOURCE",
      "Adding an inline value could hide an existing stylesheet rule.",
    );
  if (proof.external) {
    if (!fixed)unsupported();
    if (
      attr(path.node, "className") ||
      attr(path.node, "size") ||
      attr(path.node, "style") ||
      !root(anchor, owner) ||
      proof.count !== 1
    )
      unsupported();
    add("instance", owner, [prop(path.node, key)]);
    return options;
  }
  const component = forwarding(path, key);
  if (!component) {
    if (
      !/^[a-z]/.test(path.node.name.name) ||
      !safe(path.node) ||
      (attr(path.node, "className") &&
        attr(path.node, "className").value?.type !== "StringLiteral")
    )
      return options;
    // Never silently replace an unresolved utility or dynamic expression.
    if (
      key === "width" &&
      /(^|[ :])!?(w-|size-)/.test(
        attr(path.node, "className")?.value?.value ?? "",
      )
    )
      return options;
    const p = style(path.node, key,intent);
    if (proof.count === 1 && root(path, owner)) {
      add("instance", owner, [p]);
      if (direct && options.has("instance") && owner.text.length <= 131072)
        gestures.set(gesture, {signature, text: owner.text});
    }
    else {
      add("global", owner, [p]);
      if(fixed&&proof.specified!==null&&!/^(?:auto|fit-content|.*%)$/.test(proof.specified))
        localInput(path, owner, proof, key, add, lease.analysisScope);
      else if(fixed&&!attr(path.node,"style"))localInput(path, owner, proof, key, add, lease.analysisScope);
    }
    return options;
  }
  if (!proof.parent) return options;
  const container = locate(parent, proof.parent.site, lease.analysisScope);
  const nodes = calls(
    container.parentPath,
    parent,
    component,
    owner,
    new Set(lease.authored),
  );
  if (nodes.length !== proof.siblings || !nodes[proof.index]) return options;
  const selected = nodes[proof.index];
  if (!safe(selected)) return options;
  if (component.styleInput) {
    if (!root(container, parent) || proof.parentCount !== 1) return options;
    const patch = style(selected, key,intent);
    if (!patch) return options;
    add("instance", parent, [patch]);
    // Only introduce missing values. Existing explicit values, including
    // values equal to today's default, remain independent decisions.
    if (
      patch.start === patch.end &&
      nodes.length === proof.count &&
      (container.node.name.name === "main" ||
        attr(container.node, "data-page")?.value?.type === "StringLiteral")
    ) {
      const targets = nodes.map((n) => style(n, key,intent));
      if (targets.every(Boolean)) {
        const missing = targets.filter((p) => p.start === p.end);
        if (missing.length > 1) add("page", parent, missing,
            targets.flatMap((p,i) => p.start === p.end ? [i] : []));
      }
    }
    return options;
  }
  if(!fixed)return options;
  const explicit = attr(selected, key);
  const original = explicit ? explicit.value?.expression : component.def;
  if (explicit && !original) return options;
  if (
    original &&
    (original.type !== "NumericLiteral" ||
      proof.current !== original.value + "px")
  )
    return options;
  if (!attr(selected, key)) {
    if (component.def)
      add("global", owner, [{ ...component.def, render: String }]);
    else {
      const param = component.fn.node.params[0].properties.find(
        (p) => p.key?.name === key,
      );
      if (param?.value.type === "Identifier")
        add("global", owner, [
          {
            start: param.value.end,
            end: param.value.end,
            render: (v) => " = " + v,
          },
        ]);
    }
  }
  if (!root(container, parent) || proof.parentCount !== 1) return options;
  add("instance", parent, [prop(selected, key)]);
  // A whole-page decision is valid only for a declared page boundary.
  if (
    (container.node.name.name === "main" ||
      attr(container.node, "data-page")?.value?.type === "StringLiteral") &&
    nodes.length > 1 &&
    !explicit &&
    nodes.length === proof.count
  ) {
    const targets = nodes.filter((n) => !attr(n, key));
    if (targets.length > 1)
      add(
        "page",
        parent,
        targets.map((n) => prop(n, key)),
        nodes.flatMap((n,i) => targets.includes(n) ? [i] : []),
      );
  }
  return options;
}

// Host-only planning for a live command. It shares the existing source
// strategies, but may retain an unchanged candidate to assess capabilities.
// It grants no write permission; commit still uses visualSession and M05.
export function visualSourcePlan(lease, input, gesture) {
  const parsed = request.safeParse(input);
  if (!parsed.success || parsed.data.commit)
    refuse("INVALID_INPUT", "Choose a supported visual change.");
  const { proof, property, value, strategy, context } = parsed.data;
  if (proof.property !== undefined && proof.property !== property) stale();
  const intent = sizingIntent(property, value, strategy);
  if (!intent) refuse("INVALID_INPUT", "Choose a supported size.");
  const names = lease.pathFor ? { get: lease.pathFor } : new Map(lease.authored.map((name) => [lease.resolve(name).file, name]));
  const refs = [proof.target, proof.parent, proof.styles.sheet, proof.compiled]
    .filter((item) => item?.file);
  const files = [];
  for (const ref of refs) {
    const name = names.get(ref.file);
    if (!name || lease.resolve(name).revision !== ref.revision) stale();
    if (!files.includes(name)) files.push(name);
  }
  const project = openSources(lease.root, files, [], true, lease);
  try {
    const options = choices(lease, project, proof, property, value, context, intent, true, gesture);
    project.check();
    if (!options.size) unsupported();
    return new Map([...options].map(([scope, patch]) => [scope, Object.freeze({
      path: patch.source.file,
      file: lease.resolve(patch.source.file).file,
      before: patch.source.text,
      after: patch.text,
      revision: patch.source.revision,
      afterRevision: hash(patch.text),
      owner: names.get(proof.target.file),
      siteBefore: proof.target.site,
      siteAfter: patch.site ?? proof.target.site,
      tag: proof.tag,
      external: proof.external,
      ...(patch.pageIndices ? {pageIndices:patch.pageIndices} : {}),
    })]));
  } finally {
    project.close();
  }
}

// These strategies preserve authored JSX opening order. History needs the
// parent marker too, including multi-span changes before and inside a caller.
export function remapVisualSite(source, site, text, scope) {
  if (text === source.text && hash(text) === source.revision) {
    locate(source, site, scope); // validate the marker even on a byte-identical parent
    return site;
  }
  const starts = (item) => {
    const list = [];
    walk(ast(item), { JSXOpeningElement(path) { list.push(path.node.start); } });
    return list.sort((a, b) => a - b);
  };
  const before = starts(source), next = { ...source, text, revision: hash(text) };
  const index = before.findIndex((start) => marker(source, start) === site);
  const after = starts(next);
  if (index < 0 || after.length !== before.length) stale();
  return marker(next, after[index]);
}

export function visualSession(now) {
  const tickets = new Map();
  let undo;
  return async function visual(lease, session, input, cases, changes, inspect) {
    const save = async (file, revision, text, guard, dependencies, visual) => {
      const slot = changes.begin(file, revision);
      return changes.submit(slot.change, text, guard, undefined, undefined, {dependencies,visual});
    };
    if (input?.undo && Object.keys(input).length === 1) {
      if (
        !undo ||
        undo.session !== session ||
        undo.token !== input.undo ||
        undo.id !== lease.catalog.id
      )
        stale();
      const item = undo;
      await save(item.file, item.revision, item.text, undefined, item.dependencies, {intent:"undo"});
      undo = undefined;
      return { status: "undone" };
    }
    const parsed = request.safeParse(input);
    if (!parsed.success)
      refuse("INVALID_INPUT", "Choose a whole number between 0 and 10,000.");
    const { proof, property, value, strategy, commit, context } = parsed.data;
    if (proof.property !== undefined && proof.property !== property) stale();
    const intent=sizingIntent(property,value,strategy);
    if(!intent)refuse("INVALID_INPUT","Choose a supported sizing mode and value.","Use pixels, 0–100%, fill, hug or auto.","layout");
    const fingerprint = hash(
      JSON.stringify([
        lease.catalog.id,
        lease.catalog.generation,
        session,
        proof,
        property,
        context,
        value,
        strategy,
      ]),
    );
    let grant;
    if (commit) {
      grant = tickets.get(commit.ticket);
      tickets.delete(commit.ticket);
      if (!grant || grant.until <= now() || grant.fingerprint !== fingerprint)
        stale();
    }
    if (
      proof.activation &&
      !cases?.some(
        (c) =>
          !c.stale &&
          c.id === proof.activation.id &&
          c.version === proof.activation.version,
      )
    )
      stale();
    const names = lease.pathFor ? { get: lease.pathFor } : new Map(
      lease.authored.map((n) => [lease.resolve(n).file, n]),
    );
    const files = [
      ...new Set(
        [proof.target, proof.parent].filter(Boolean).map((r) => {
          const name = names.get(r.file);
          if (!name || lease.resolve(name).revision !== r.revision) stale();
          return name;
        }),
      ),
    ];
    const css = proof.styles.sheet ?? proof.compiled;
    if (css?.file) {
      const name = names.get(css.file);
      if (
        !name ||
        !name.endsWith(".css") ||
        lease.resolve(name).revision !== css.revision
      )
        stale();
      files.push(name);
    }
    if(typeof inspect!=="function")
      refuse("UNVERIFIED","Layout evidence is unavailable. No changes were made.","Reconnect the live preview.","layout");
    const layoutFault=(code,report)=>{
      const issues=report.assessment?.issues??[];
      const message=issues.includes("inactive")
        ?"Activate this breakpoint or interaction state before editing it."
        :issues.includes("clamped")
          ?"The requested size is constrained by this layout. Choose a value within its limits."
          :issues.some(i=>i.startsWith("overflow-"))
            ?"This change introduces overflow. Reduce the size or change the owning layout first."
            :"Quil cannot verify this layout change safely in the current view.";
      refuse(code,message,"Adjust the value or select a supported, stable view. No changes were made.","layout");
    };
    const query={property,value,strategy,context};
    async function fresh(){
      const captured=await inspect(proof.instance,query);
      const parsed=visualPreflightSchema.safeParse(captured);
      if(!parsed.success)refuse("UNVERIFIED","The preview returned incomplete layout evidence.","Reconnect the preview.","layout");
      const data=parsed.data;
      if(JSON.stringify(data.proof)!==JSON.stringify(proof))stale();
      const refusal=layoutWriteRefusal(data.report,proof,property,value,strategy);
      if(refusal==="STALE_TARGET")stale();
      if(refusal)layoutFault(refusal,data.report);
      return {...data,key:hash(JSON.stringify(data))};
    }
    async function verifyDependencies(dependencies){
      // Verify actual authored bytes, not only the mounted record or a
      // filesystem notification. No paths from the guest are accepted.
      for(let offset=0;offset<dependencies.length;offset+=16)
        await Promise.all(dependencies.slice(offset,offset+16).map(async d=>{
          const name=names.get(d.file);
          if(!name||lease.resolve(name).revision!==d.revision)stale();
          await lease.verifyFile(name);
        }));
      if(!lease.inputsCurrent())stale();
    }
    const project = openSources(lease.root, files, [], true, lease);
    try {
      const options = choices(lease, project, proof, property, value, context,intent);
      project.check();
      if (!options.size) unsupported();
      if (!commit) {
        const assessment=await fresh();
        await verifyDependencies(assessment.dependencies);
        project.check();
        const ticket = crypto.randomUUID();
        if (tickets.size >= 32) tickets.delete(tickets.keys().next().value);
        tickets.set(ticket, { fingerprint, layoutKey:assessment.key, dependencies:assessment.dependencies,
          scopes:[...options.keys()], until: now() + 30000 });
        return { status: "ready", ticket, scopes: [...options.keys()],layoutPreview:assessment.report };
      }
      if (commit.sharedState !== (commit.scope==="global" ? proof.activation?.id : undefined)) unsupported();
      const patch = options.get(commit.scope);
      if (!patch||!grant.scopes.includes(commit.scope)) unsupported();
      const { source, text } = patch;
      const file = lease.resolve(source.file).file;
      let accepted;
      const dependencies=grant.dependencies.map(d=>({path:names.get(d.file),revision:d.revision}));
      const result = await save(source.file, source.revision, text,async()=>{
        await verifyDependencies(grant.dependencies);
        const current=await fresh();
        if(grant.layoutKey!==current.key||grant.until<=now())stale();
        project.check();
        accepted=current.report;
        return ()=>{if(grant.until<=now())stale()};
      },dependencies,{property,scope:commit.scope,tag:proof.tag});
      undo = {
        session,
        id: lease.catalog.id,
        file: source.file,
        revision: result.receipt.after.revision,
        text: source.text,
        dependencies:dependencies.map(d=>d.path===source.file?{path:d.path,revision:result.receipt.after.revision}:d),
        token: crypto.randomUUID(),
      };
      tickets.clear();
      const check =
        proof.count === 1 && !proof.activation
          ? {
              file,
              revision: undo.revision,
              site: patch.site ?? proof.target.site,
              external: proof.external,
              tag: proof.tag,
              context,
              property,
              value,
              strategy,
              ...(proof.gapOwner?{gapOwner:proof.gapOwner}:{}),
              ...(proof.interactionPreview?{interactionPreview:true}:{}),
              ...(intent.mode!=="fixed"?{expectedMeasured:accepted.assessment.measured,
                viewport:accepted.viewport}:{}),
            }
          : undefined;
      return { status: "saved", undo: undo.token, check };
    } finally {
      project.close();
    }
  };
}

// Edit one authored CSS Module rule. Never serialize the rest of the sheet.
import postcss from "postcss";
import { appearance } from "../src/engine/commands/appearance.mjs";
import { applySpans } from "./transform.mjs";
import { sizingIntent,sourceSizingAllowed } from "./sizing.mjs";
import { isSpacingProperty, spacingRelated, spacingEdits } from "../src/engine/commands/spacing.mjs";
import { posix } from "node:path";
import { rawSpan } from "../dist/sites.mjs";
import { refuse } from "../src/engine/mapping/result.ts";

const ambiguous = () =>
  refuse(
    "AMBIGUOUS_SOURCE",
    "This rule overlaps another style or uses a dynamic value. No changes were made.",
  );
const states = ["hover", "focus", "focus-visible", "active", "disabled"];
function condition(at) {
  if (at.type !== "atrule" || at.name !== "media" || !at.nodes) ambiguous();
  const match = /^\(\s*(min|max)-width\s*:\s*([1-9]\d{0,3})px\s*\)$/.exec(
    at.params,
  );
  if (!match) ambiguous();
  return match[1] + ":" + match[2];
}

export function modulePatch(owner, path, sheet, property, context, value, live, intent=sizingIntent(property,value)) {
  if(!intent)ambiguous();
  const expr = path.node.attributes.find((a) => a.name?.name === "className")
    ?.value?.expression;
  if (
    !sheet?.file.endsWith(".module.css") ||
    expr?.type !== "MemberExpression" ||
    expr.computed ||
    expr.object.type !== "Identifier" ||
    expr.property.type !== "Identifier" ||
    !/^[A-Za-z_][\w]*$/.test(expr.property.name) ||
    (live?.styles?.sheet?.local !== undefined && live.styles.sheet.local !== expr.property.name)
  )
    ambiguous();
  const binding = path.scope.getBinding(expr.object.name);
  if (
    !binding?.path.isImportDefaultSpecifier() ||
    binding.constantViolations.length
  )
    ambiguous();
  const spec = binding.path.parentPath.node.source.value;
  if (
    !spec.startsWith(".") ||
    posix.join(posix.dirname(owner.file), spec) !== sheet.file
  )
    ambiguous();
  const base = "." + expr.property.name;
  const tree = postcss.parse(sheet.text, { from: undefined });
  const slots = new Map();
  let baseRule = false;
  function visit(nodes, media = "") {
    for (const rule of nodes) {
      if (rule.type === "comment") continue;
      if (rule.type === "atrule" && !media) {
        visit(rule.nodes, condition(rule));
        continue;
      }
      if (rule.type !== "rule" || !/^\.[\w-]+(?::[\w-]+)?$/.test(rule.selector))
        ambiguous();
      const [name, state] = rule.selector.split(":");
      if (name !== base) continue;
      if (state && (!states.includes(state) || media)) ambiguous();
      const slot = media || state || "base";
      if (slot === "base") baseRule = true;
      if (slots.has(slot)) ambiguous();
      let decl;
      const spacing=[];
      for (const item of rule.nodes) {
        if (item.type === "comment") continue;
        if (
          item.type !== "decl" ||
          /^(composes|all)$/i.test(item.prop) ||
          /\\/.test(item.prop)
        )
          ambiguous();
        const key = item.prop.toLowerCase();
        if(isSpacingProperty(property)) {
          if(spacingRelated(key,property))spacing.push({key,raw:item.value,unsafe:!!item.important,decl:item});
          continue;
        }
        if(appearance.isAppearance(property)&&appearance.related(property,key)&&key!==property)ambiguous();
        if (
          (property === "padding" && key.startsWith("padding-")) ||
          (property === "border-radius" && /^border-.*-radius$/.test(key)) ||
          (["width", "height"].includes(property) &&
            /^(inline|block)-size$/.test(key))
        )
          ambiguous();
        if (key !== property) continue;
        if (decl || item.important) ambiguous();
        decl = item;
      }
      slots.set(slot, { rule, decl, spacing });
    }
  }
  visit(tree.nodes);
  if (!baseRule) ambiguous();
  const slot =
    context.kind === "media" ? context.edge + ":" + context.px : context.kind;
  const target = slots.get(slot);
  if(isSpacingProperty(property)) {
    if(slot!=="base"||!live||[...slots].some(([k,v])=>k!=="base"&&v.spacing.length))ambiguous();
    const edits=spacingEdits(property,target?.spacing,value);
    if(!edits||edits.some(e=>e.selectedBefore.some(n=>n+"px"!==live.current)))ambiguous();
    const spans=edits.map(({declaration,css,changed})=>{
      const {start,end}=rawSpan(sheet,declaration.decl), expected=sheet.text.slice(start,end);
      if(expected.trim()!==declaration.raw.trim())ambiguous();
      return {start,end,expected,replacement:changed?css:expected};
    });
    const text=applySpans(sheet.text,spans);
    postcss.parse(text,{from:undefined});
    return text;
  }
  if(appearance.isAppearance(property)){
    if(slot!=="base"||!live||!target?.decl||[...slots].some(([k,v])=>k!=="base"&&v.decl)||appearance.sourceValue(property,target.decl.value,false)!==live.current)ambiguous();
    const {start,end}=rawSpan(sheet,target.decl),expected=sheet.text.slice(start,end);
    if(expected.trim()!==target.decl.value.trim())ambiguous();
    const text=applySpans(sheet.text,[{start,end,expected,replacement:value}]);
    postcss.parse(text,{from:undefined});return text;
  }
  if(live){
    const active=(key)=>{
      if(key==="base")return true;
      if(!key.includes(":"))return live.activeStates.includes(key)||live.interactionPreview?.kind===key;
      const [edge,n]=key.split(":");
      return edge==="min"?live.viewport>=+n:live.viewport<=+n;
    };
    if(!active(slot))refuse("UNVERIFIED","Activate this rule before changing it.","Preview the matching state or viewport.","layout");
    // A different active conditional declaration can mask the intended
    // source change. Do not use an unconditional temporary override to
    // claim that a masked declaration would render.
    for(const [other,entry] of slots)
      if(other!==slot&&other!=="base"&&entry.decl&&active(other))ambiguous();
  }
  // Appending a broader breakpoint after a narrower rule would hide
  // its intentional override. Reject competing ranges instead of reordering.
  for (const [other, entry] of slots) {
    if (!entry.decl || other === slot || !other.includes(":")) continue;
    if (
      slot === "base" &&
      entry.rule.source.start.offset < target.rule.source.start.offset
    )
      ambiguous();
    if (context.kind === "media" && !target?.decl) {
      const [edge, n] = other.split(":");
      if (
        edge === context.edge ||
        (edge === "max" ? +n >= context.px : +n <= context.px)
      )
        ambiguous();
    }
  }
  if (
    context.kind === "media" &&
    target &&
    slots.get("base").decl &&
    target.rule.source.start.offset < slots.get("base").rule.source.start.offset
  )
    ambiguous();
  const px = intent.css;
  let text;
  if (target?.decl) {
    const d = target.decl;
    if (!sourceSizingAllowed(d.value,intent,property)) ambiguous();
    const { start, end } = rawSpan(sheet, d);
    text = applySpans(sheet.text,[{start,end,expected:sheet.text.slice(start,end),replacement:px}]);
  } else if (target) {
    const at =
      target.rule.source.end.offset -
      1 +
      Number(sheet.text.startsWith("\uFEFF"));
    if (sheet.text[at] !== "}") ambiguous();
    const before = sheet.text.slice(0, at);
    text =
      before +
      (/[{;]\s*$/.test(before) ? "" : ";") +
      " " +
      property +
      ": " +
      px +
      "; " +
      sheet.text.slice(at);
  } else {
    const body = "{ " + property + ": " + px + "; }";
    const rule =
      context.kind === "media"
        ? "@media (" +
          context.edge +
          "-width: " +
          context.px +
          "px) { " +
          base +
          " " +
          body +
          " }"
        : base + ":" + context.kind + " " + body;
    const newline = sheet.text.includes("\r\n") ? "\r\n" : "\n";
    text = sheet.text + newline + rule + newline;
  }
  postcss.parse(text, { from: undefined });
  return text;
}

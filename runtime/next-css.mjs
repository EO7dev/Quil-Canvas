// Only the disposable Next tree receives these provenance declarations.
// The authored stylesheet, compiler configuration and writer stay untouched.
import { randomBytes } from "node:crypto";
import postcss from "postcss";

export const markerProperty = "--quil-next-rule-proof";
export function markNextCss(text) {
  // Keep single-class states and breakpoints in the mirror, but never
  // certify a class with a conditional cascade. Only unrelated flat
  // siblings remain eligible for direct edits.
  if (text.toLowerCase().includes(markerProperty)) return null;
  let tree;
  try { tree = postcss.parse(text, { from: undefined }); }
  catch { return null; } // Let Next surface the original compiler error.
  const entries = [];
  let total = 0;
  const selectors = new Set();
  const conditional = new Set();
  const skipped = new Set();
  function isolate(rule) {
    if(rule.type!=="rule" || !/^\.[A-Za-z_][\w-]*(?::(?:hover|focus|active|disabled|focus-visible))?$/.test(rule.selector) ||
      rule.nodes.some(n=>n.type!=="comment" && (n.type!=="decl" || /^(?:composes|all)$/i.test(n.prop) || /\\/.test(n.prop))))return false;
    conditional.add(rule.selector.split(":")[0]);
    return true;
  }
  for(const rule of tree.nodes){
    if(rule.type==="atrule" && rule.name==="media" && /^\(\s*(min|max)-width\s*:\s*[1-9]\d{0,3}px\s*\)$/.test(rule.params)){
      if(!rule.nodes?.every(n=>n.type==="comment"||isolate(n)))return null;
      skipped.add(rule);
    } else if(rule.type==="rule" && rule.selector.includes(":")){
      if(!isolate(rule))return null;
      skipped.add(rule);
    }
  }
  if(skipped.size>128 || conditional.size>128 || text.length>128000)return null;
  for (const rule of tree.nodes) {
    if(skipped.has(rule))continue;
    if (rule.type === "comment") continue;
    if (rule.type !== "rule" || !/^\.[A-Za-z_][\w-]*$/.test(rule.selector) ||
        selectors.has(rule.selector) || entries.length >= 128 ||
        !rule.nodes.length || rule.nodes.some(n => n.type !== "comment" &&
          (n.type !== "decl" || /^(?:composes|all)$/i.test(n.prop) || /\\/.test(n.prop))))
      return null;
    if ((total += rule.toString().length) > 128000) return null;
    selectors.add(rule.selector);
    if(conditional.has(rule.selector))continue;
    const token = "q" + randomBytes(24).toString("hex");
    entries.push({ token, local:rule.selector.slice(1), declarations: rule.nodes.filter(n => n.type === "decl").map(n => [n.prop, n.value, !!n.important]) });
    rule.append({ prop: markerProperty, value: token });
  }
  return entries.length ? { code: tree.toString(), entries } : null;
}

// Shared literal proof is deliberately separate from the CSS Module adapter.
// No guessed filename/bundler class hash is sufficient to authorize preview.
export const globalMarkerProperty = "--quil-global-rule-proof";
export function markNextGlobals(text) {
  if (text.length > 1500000 || text.toLowerCase().includes(globalMarkerProperty)) return null;
  let tree;
  try { tree = postcss.parse(text, { from: undefined }); } catch { return null; }
  const entries = [];
  for (const rule of tree.nodes) {
    if (rule.type !== "rule" || !/^(:root|html|\.dark|\.light)$/.test(rule.selector) ||
        rule.nodes.some(n=>n.type!=="decl"&&n.type!=="comment")) continue;
    const names = rule.nodes.filter(n=>n.type==="decl"&&/^--[\w-]+$/.test(n.prop)&&!n.important&&!n.raws.value).map(n=>n.prop);
    if (!names.length) continue;
    if (entries.length >= 128) return null;
    const token="q"+randomBytes(24).toString("hex");
    entries.push({token,scope:rule.selector,names:[...new Set(names)]});
    rule.append({prop:globalMarkerProperty,value:token});
  }
  return entries.length?{code:tree.toString(),entries}:null;
}

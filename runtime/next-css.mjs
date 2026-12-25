// Only the disposable Next tree receives these provenance declarations.
// The authored stylesheet, compiler configuration and writer stay untouched.
import { randomBytes } from "node:crypto";
import postcss from "postcss";

export const markerProperty = "--quil-next-rule-proof";
export function markNextCss(text) {
  // Refuse the entire sheet rather than certify a subset of an ambiguous
  // cascade. This profile deliberately excludes nesting, composition,
  // conditional rules and authored use of the reserved property.
  if (text.toLowerCase().includes(markerProperty)) return null;
  let tree;
  try { tree = postcss.parse(text, { from: undefined }); }
  catch { return null; } // Let Next surface the original compiler error.
  const entries = [];
  let total = 0;
  const selectors = new Set();
  for (const rule of tree.nodes) {
    if (rule.type === "comment") continue;
    if (rule.type !== "rule" || !/^\.[A-Za-z_][\w-]*$/.test(rule.selector) ||
        selectors.has(rule.selector) || entries.length >= 128 ||
        !rule.nodes.length || rule.nodes.some(n => n.type !== "comment" &&
          (n.type !== "decl" || /^(?:composes|all)$/i.test(n.prop) || /\\/.test(n.prop))))
      return null;
    if ((total += rule.toString().length) > 128000) return null;
    selectors.add(rule.selector);
    const token = "q" + randomBytes(24).toString("hex");
    entries.push({ token, local:rule.selector.slice(1), declarations: rule.nodes.filter(n => n.type === "decl").map(n => [n.prop, n.value, !!n.important]) });
    rule.append({ prop: markerProperty, value: token });
  }
  return entries.length ? { code: tree.toString(), entries } : null;
}

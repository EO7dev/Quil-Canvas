import postcss from "postcss";
import { ids, limits, alignments } from "./rules.mjs";
// Deliberately closed grammar for the example's editable stylesheet.
// No parent, offset, transform, order or arbitrary CSS operations.
function validate(prop, value) {
  if (prop === "justify-self" && alignments.includes(value)) return;
  if (
    Object.hasOwn(limits, prop) &&
    typeof value === "string" &&
    /^(0|[1-9]\d*)px$/.test(value)
  ) {
    const [min, max] = limits[prop],
      n = parseInt(value);
    if (n >= min && n <= max) return;
  }
  throw Error("Unsupported property or value: " + prop);
}
function parse(css) {
  if (typeof css !== "string" || css.length > 4096)
    throw Error("Invalid stylesheet");
  const root = postcss.parse(css, { from: undefined }),
    seen = new Map();
  for (const rule of root.nodes) {
    if (rule.type === "comment") continue;
    const id = rule.selector?.slice(1);
    if (
      rule.type !== "rule" ||
      !rule.selector.startsWith("#") ||
      !ids.includes(id) ||
      seen.has(id)
    )
      throw Error("Unsupported or repeated selector");
    const values = new Map();
    for (const d of rule.nodes) {
      if (d.type === "comment") continue;
      if (d.type !== "decl" || d.important || values.has(d.prop))
        throw Error("Ambiguous declaration");
      validate(d.prop, d.value);
      values.set(d.prop, d);
    }
    if (values.size !== 3) throw Error("Missing declaration");
    seen.set(id, values);
  }
  if (seen.size !== ids.length) throw Error("Missing card");
  return { root, seen };
}
export function read(css, id) {
  const props = parse(css).seen.get(id);
  if (!props) throw Error("Unknown target");
  return Object.fromEntries([...props].map(([k, v]) => [k, v.value]));
}
export function edit(css, id, prop, value) {
  const { root, seen } = parse(css);
  validate(prop, value);
  const node = seen.get(id)?.get(prop);
  if (!node) throw Error("No editable declaration");
  node.value = value;
  return root.toString();
}

import type MagicString from "magic-string";
import type { Expression, JSXOpeningElement } from "@babel/types";

// Only public presentation props. Wrapping an already evaluated expression
// preserves evaluation order and identity. No inspection of object properties.
export function traceProps(
  code: MagicString,
  opening: JSXOpeningElement,
  id: string,
  bom: number,
) {
  const allowed =
    /^(size|variant|className|color|fill|stroke|strokeWidth|absoluteStrokeWidth|width|height|animate|initial|exit|whileHover|whileTap|whileFocus|whileDrag|whileInView|layout|transition)$/;
  const channel =
    /^(opacity|x|y|scale|scaleX|scaleY|rotate|color|backgroundColor|width|height|transition|duration|delay|damping|stiffness|repeat|mass)$/;
  function wrap(node: Expression, path: string, depth: number) {
    if (depth > 3) return;
    if (node.type === "ObjectExpression") {
      for (const p of node.properties) {
        if (
          p.type !== "ObjectProperty" ||
          p.computed ||
          p.shorthand ||
          p.key.type !== "Identifier" ||
          !channel.test(p.key.name)
        )
          continue;
        wrap(p.value as Expression, path + "." + p.key.name, depth + 1);
      }
      return;
    }
    if (node.type === "ArrayExpression") {
      node.elements.slice(0, 32).forEach((n, i) => {
        if (n && n.type !== "SpreadElement") wrap(n, path + "." + i, depth + 1);
      });
      return;
    }
    if (
      !/^(Identifier|MemberExpression|OptionalMemberExpression|CallExpression|OptionalCallExpression|LogicalExpression|ConditionalExpression|BinaryExpression|TemplateLiteral|UnaryExpression|AwaitExpression)$/.test(
        node.type,
      )
    )
      return;
    const key = JSON.stringify(path);
    code.appendLeft(
      node.start! - bom,
      '((v=>{try{if(typeof window!=="undefined")globalThis[Symbol.for("quil.preview.scalar.v1")]?.("' +
        id +
        '",' +
        key +
        ",v)}catch{}return v})(",
    );
    code.prependLeft(node.end! - bom, "))");
  }
  for (const a of opening.attributes) {
    if (
      a.type === "JSXAttribute" &&
      a.name.type === "JSXIdentifier" &&
      allowed.test(a.name.name) &&
      a.value?.type === "JSXExpressionContainer" &&
      a.value.expression.type !== "JSXEmptyExpression"
    )
      wrap(a.value.expression, a.name.name, 0);
  }
}

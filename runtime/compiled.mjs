import { z } from "zod";
import postcss from "postcss";
import { sourceSizingAllowed,utilitySizingToken } from "./sizing.mjs";
import { refuse } from "../src/engine/mapping/result.ts";
import { rawSpan } from "../dist/sites.mjs";
import { posix } from "node:path";
export const compiledSchema = z
  .strictObject({
    kind: z.enum(["sheet", "utility", "emotion", "styled"]),
    file: z.uuid().nullable(),
    revision: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .nullable(),
    name: z.string().max(160),
    media: z.array(z.string().max(200)).max(4),
    layer: z.string().max(128),
    value: z.string().max(160),
    affected: z.int().positive(),
  })
  .nullable();
const decline = () =>
  refuse("AMBIGUOUS_SOURCE", "Could not separate this style from other rules.");
export function compiledOwner(signal, source, path, files, current,intent,specified) {
  const { name, kind, value, media } = signal;
  const attr = path.node.attributes.find((a) => a.name?.name === "className");
  const raw = source.text;
  const range = (source, start, end, syntax, render = (v) => v + "px") => ({
    source,
    start,
    end,
    syntax,
    render,
    conditions: media,
  });
  if (
    path.node.attributes.some((a) => a.type === "JSXSpreadAttribute") ||
    !/^\d+(\.\d+)?px$/.test(current)
  )
    decline();
  const sheet = files.find(
    (s) => s.revision === signal.revision && s.file.endsWith(".css"),
  );
  if (kind === "utility") {
    if (
      !sheet ||
      !/@import\s+["']tailwindcss(?:\/utilities.css)?["']/.test(sheet.text) ||
      attr?.value?.type !== "StringLiteral"
    )
      decline();
    const literal = attr.value;
    const tokens = [...literal.value.matchAll(/\S+/g)].filter(
      (t) => t[0] === name,
    );
    const match = /^((?:(?:sm|md|lg|xl|2xl):)?)w-(\d+|\[(\d+)px\]|\[(\d+(?:\.\d+)?)%\]|full|auto|fit)$/.exec(name);
    if (
      !match ||
      tokens.length !== 1 ||
      raw.slice(literal.start + 1, literal.end - 1) !== literal.value ||
      !!match[1] !== !!media.length
    )
      decline();
    const original=match[3]?match[3]+"px":match[4]?match[4]+"%":
      match[2]==="full"?"100%":match[2]==="auto"?"auto":match[2]==="fit"?"fit-content":null;
    if(original!==null?value!==original:value!=="calc(var(--spacing) * "+match[2]+")")decline();
    if(original&&!/^\d+px$/.test(original)&&(!intent?.explicit||specified!==original))decline();
    const start = literal.start + 1 + tokens[0].index;
    return range(
      source,
      start,
      start + name.length,
      "tailwind",
      (v) => intent?utilitySizingToken(match[1],intent):match[1]+"w-["+v+"px]",
    );
  }
  if(media.length||!(intent?sourceSizingAllowed(value,intent,"width"): /^\d+px$/.test(value))||
     (value!==current&&(!intent?.explicit||value!==specified)))decline();
  if (kind === "sheet") {
    if (!sheet || !sheet.file.endsWith(".module.css")) decline();
    const expr = attr?.value?.expression;
    if (
      expr?.type !== "MemberExpression" ||
      expr.computed ||
      expr.object.type !== "Identifier"
    )
      decline();
    const b = path.scope.getBinding(expr.object.name);
    if (!b?.path.isImportDefaultSpecifier() || b.constantViolations.length)
      decline();
    const spec = b.path.parentPath.node.source.value;
    if (
      !spec.startsWith(".") ||
      posix.join(posix.dirname(source.file), spec) !== sheet.file
    )
      decline();
    const rules = postcss
      .parse(sheet.text, { from: undefined })
      .nodes.filter((n) => n.type !== "comment");
    if (
      rules.length !== 1 ||
      rules[0].type !== "rule" ||
      rules[0].selector !== "." + expr.property.name ||
      rules[0].nodes.some((n) => n.type !== "decl" || n.prop === "composes")
    )
      decline();
    const widths = rules[0].nodes.filter((d) => d.prop === "width");
    if (widths.length !== 1 || widths[0].value !== value || widths[0].important)
      decline();
    const { start, end } = rawSpan(sheet, widths[0]);
    return range(sheet, start, end, "css-module",v=>intent?.css??v+"px");
  }
  const binding = path.scope.getBinding(path.node.name.name);
  if (!binding?.path.isVariableDeclarator() || !binding.constant) decline();
  const init = binding.path.node.init;
  const member = init?.tag ?? init?.callee;
  if (
    member?.type !== "MemberExpression" ||
    member.computed ||
    member.object.type !== "Identifier"
  )
    decline();
  const factory = binding.path.scope.getBinding(member.object.name);
  if (
    !factory?.path.isImportDefaultSpecifier() ||
    factory.path.parentPath.node.source.value !==
      (kind === "emotion" ? "@emotion/styled" : "styled-components")
  )
    decline();
  if (
    kind === "styled" &&
    init.type === "TaggedTemplateExpression" &&
    !init.quasi.expressions.length
  ) {
    const body = raw.slice(init.quasi.start + 1, init.quasi.end - 1);
    if (
      !/^\s*width\s*:\s*(?:\d+(?:\.\d+)?(?:px|%)|auto|fit-content)\s*;?\s*$/.test(body) ||
      body.match(/width\s*:\s*([^;\s]+)/)?.[1] !== value
    )
      decline();
    const start = init.quasi.start + 1 + body.indexOf(value);
    return range(source, start, start + value.length, "css-in-js",v=>intent?.css??v+"px");
  }
  const object = init.arguments?.[0],
    field = object?.properties?.[0];
  if (
    kind !== "emotion" ||
    init.arguments.length !== 1 ||
    object?.properties?.length !== 1 ||
    field.type !== "ObjectProperty" ||
    field.computed ||
    field.key.name !== "width" ||
    field.value.type !== "StringLiteral" ||
    raw.slice(field.value.start + 1, field.value.end - 1) !== value
  )
    decline();
  return range(source, field.value.start + 1, field.value.end - 1, "css-in-js",v=>intent?.css??v+"px");
}

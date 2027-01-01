import type { ResolvedConfig } from "vite";
import { createRequire } from "node:module";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import babel, { type NodePath } from "@babel/traverse";
import type * as t from "@babel/types";
import postcss from "postcss";
import type { Source } from "../../../contracts/Quil-Engine-Contract";
import type { Sources } from "../project/sources.ts";
const walk = (babel as unknown as { default: typeof babel }).default ?? babel;
type Field = { media: number; value: string; start: number; end: number };
export type StyleDefinition = {
  tag: string;
  library: string;
  version: string;
  source: Source;
  name: string;
  fields: Field[];
  prop?: string;
  issue?: string;
};

// The adapters accept only a single width rule per condition. A generated
// class, readable label or coincidentally equal value is insufficient.
function breakpoint(value: string) {
  const match = /^@media\s*\(min-width:\s*(\d+)px\)$/.exec(value);
  if (!match) throw Error("Unsupported media condition");
  return Number(match[1]);
}
function emotion(node: t.Expression, fields: Field[], media = 0) {
  if (node.type !== "ObjectExpression") throw Error("Dynamic Emotion style");
  for (const p of node.properties) {
    if (p.type !== "ObjectProperty" || p.computed)
      throw Error("Unknown Emotion property");
    const name =
      p.key.type === "StringLiteral"
        ? p.key.value
        : p.key.type === "Identifier"
          ? p.key.name
          : "";
    if (
      name.startsWith("@media") &&
      !media &&
      p.value.type === "ObjectExpression"
    )
      emotion(p.value, fields, breakpoint(name));
    else if (name === "width" && p.value.type === "StringLiteral")
      fields.push({
        media,
        value: p.value.value,
        start: p.value.start! + 1,
        end: p.value.end! - 1,
      });
    else throw Error("Unsupported Emotion property or interpolation");
  }
}
function styled(node: t.TaggedTemplateExpression, fields: Field[]) {
  const quasi = node.quasi;
  if (quasi.expressions.length)
    throw Error("Dynamic styled-components interpolation");
  const css = quasi.quasis[0].value.raw;
  if (css.includes("\\")) throw Error("Escaped template");
  const root = postcss.parse(css);
  root.walk((n) => {
    if (n.type === "atrule" && n.name === "media" && n.parent === root) return;
    if (n.type !== "decl" || n.prop !== "width" || n.important || n.raws.value)
      throw Error("Unsupported template syntax");
    const media =
      n.parent === root
        ? 0
        : n.parent?.type === "atrule"
          ? breakpoint("@media " + n.parent.params)
          : -1;
    const start =
      quasi.start! +
      1 +
      n.source!.start!.offset +
      n.prop.length +
      n.raws.between!.length;
    fields.push({ media, value: n.value, start, end: start + n.value.length });
  });
}

// Accept only a whole width value. Recognize the shape of a projection,
// never invoke project code or treat a computed result as an editable literal.
function interpolation(
  path: NodePath<t.VariableDeclarator>,
  init: t.CallExpression | t.TaggedTemplateExpression,
  def: StyleDefinition,
) {
  let expr: t.Node | undefined, arrow: t.ArrowFunctionExpression | undefined;
  if (init.type === "CallExpression") {
    const arg = init.arguments[0];
    if (arg?.type === "ArrowFunctionExpression") arrow = arg;
    const object = arrow?.body ?? arg;
    if (object?.type !== "ObjectExpression" || object.properties.length !== 1)
      return false;
    const field = object.properties[0];
    if (
      field.type !== "ObjectProperty" ||
      field.computed ||
      field.key.type !== "Identifier" ||
      field.key.name !== "width"
    )
      return false;
    expr = field.value;
  } else {
    const { quasis, expressions } = init.quasi;
    if (
      expressions.length !== 1 ||
      !/^\s*width\s*:\s*$/.test(quasis[0].value.raw) ||
      !/^\s*;?\s*$/.test(quasis[1].value.raw)
    )
      return false;
    expr = expressions[0];
    if (expr.type === "ArrowFunctionExpression") {
      arrow = expr;
      expr = arrow.body;
    }
  }
  if (arrow) {
    const param = arrow.params[0];
    if (
      arrow.async ||
      arrow.params.length !== 1 ||
      param.type !== "Identifier" ||
      expr.type !== "MemberExpression" ||
      expr.computed ||
      expr.object.type !== "Identifier" ||
      expr.object.name !== param.name ||
      expr.property.type !== "Identifier" ||
      !/^\$[a-zA-Z]\w*$/.test(expr.property.name)
    )
      return false;
    def.prop = expr.property.name;
    return true;
  }
  if (expr.type !== "Identifier") return false;
  const binding = path.scope.getBinding(expr.name);
  if (
    !binding?.constant ||
    binding.kind !== "const" ||
    !binding.path.isVariableDeclarator() ||
    binding.path.node.id.type !== "Identifier" ||
    binding.referencePaths.length !== 1 ||
    binding.referencePaths[0].node !== expr ||
    !binding.path.parentPath.parentPath?.isProgram()
  )
    return false;
  const token = binding.path.node.init;
  if (token?.type !== "StringLiteral" || !/^\d+px$/.test(token.value))
    return false;
  def.fields.push({
    media: 0,
    value: token.value,
    start: token.start! + 1,
    end: token.end! - 1,
  });
  return true;
}

export function styleIndex(project: Sources) {
  let config: ResolvedConfig | undefined;
  function configure(input: ResolvedConfig) {
    config = input;
  }
  function approved(library: string) {
    if (!config || config.command !== "serve" || config.mode !== "development")
      return false;
    if (
      config.plugins.some(
        (p) =>
          p.transform && !/^(?:vite:|builtin:|quil-read-only$)/.test(p.name),
      )
    )
      return false;
    return !config.resolve.alias.some(({ find }) =>
      typeof find === "string"
        ? library === find || library.startsWith(find + "/")
        : new RegExp(find.source, find.flags).test(library),
    );
  }
  function version(name: string, file: string): string {
    try {
      const req = createRequire(join(project.directory, file));
      const pkg = JSON.parse(
        readFileSync(req.resolve(name + "/package.json"), "utf8"),
      );
      return pkg.name === name ? pkg.version : "unknown";
    } catch {
      return "unknown";
    }
  }
  let usesStyled = false;
  function collect(source: Source, ast: t.File) {
    const hosts = new Map<number, StyleDefinition>();
    // Both supported adapters require a direct import. Use decoded AST
    // specifiers, including escaped spelling, rather than a text search.
    if (!ast.program.body.some(n => n.type === "ImportDeclaration" &&
        ["styled-components", "@emotion/styled"].includes(n.source.value))) return hosts;
    usesStyled = true;
    const definitions = new Map<t.Node, StyleDefinition>();
    walk(ast, {
      VariableDeclarator(path: NodePath<t.VariableDeclarator>) {
        const { init, id } = path.node;
        if (
          !init ||
          id.type !== "Identifier" ||
          path.parentPath.node.type !== "VariableDeclaration" ||
          path.parentPath.node.kind !== "const"
        )
          return;
        const member =
          init.type === "CallExpression"
            ? init.callee
            : init.type === "TaggedTemplateExpression"
              ? init.tag
              : null;
        if (
          !member ||
          member.type !== "MemberExpression" ||
          member.computed ||
          member.object.type !== "Identifier" ||
          member.property.type !== "Identifier" ||
          !["article", "button", "div", "span", "section", "p"].includes(
            member.property.name,
          )
        )
          return;
        const binding = path.scope.getBinding(member.object.name);
        if (
          !binding?.path.isImportDefaultSpecifier() ||
          !binding.path.parentPath.isImportDeclaration()
        )
          return;
        const library = binding.path.parentPath.node.source.value;
        if (!["@emotion/styled", "styled-components"].includes(library)) return;
        const installed = version(library, source.file);
        project.validateEnvironment(
          () => version(library, source.file) === installed,
        );
        const def: StyleDefinition = {
          tag: member.property.name,
          library,
          version: installed,
          source,
          name: id.name,
          fields: [],
        };
        definitions.set(path.node, def);
        try {
          if (!approved(library))
            throw Error("Unverified compiler or import alias");
          if (
            library === "@emotion/styled" &&
            installed === "11.14.1" &&
            init.type === "CallExpression" &&
            init.arguments.length === 1
          ) {
            if (!interpolation(path, init, def)) {
              const arg = init.arguments[0];
              if (arg.type !== "ObjectExpression")
                throw Error("Unsupported Emotion callback");
              emotion(arg, def.fields);
            }
          } else if (
            library === "styled-components" &&
            installed === "6.7.0" &&
            init.type === "TaggedTemplateExpression"
          ) {
            if (!interpolation(path, init, def)) styled(init, def.fields);
          } else
            throw Error("Unsupported installed library or compiler syntax");
          if (
            (!def.fields.length && !def.prop) ||
            new Set(def.fields.map((f) => f.media)).size !==
              def.fields.length ||
            def.fields.some(
              (f) => source.text.slice(f.start, f.end) !== f.value,
            )
          )
            throw Error("Ambiguous original CSS ranges");
        } catch (e) {
          def.issue = e instanceof Error ? e.message : "Unsupported CSS";
        }
      },
    });
    walk(ast, {
      JSXOpeningElement(path) {
        const tag = path.node.name;
        if (tag.type !== "JSXIdentifier") return;
        const binding = path.scope.getBinding(tag.name);
        if (!binding?.constant) return;
        const definition = definitions.get(binding.path.node);
        if (definition) hosts.set(path.node.start!, definition);
      },
    });
    return hosts;
  }
  return { collect, configure, get usesStyled() { return usesStyled; } };
}

import { parse } from "@babel/parser";
import {
  traverse,
  type Node,
  type ObjectExpression,
  type JSXOpeningElement,
} from "@babel/types";
import postcss from "postcss";
import { posix } from "node:path";
import type {
  PageDefinition,
  FileId,
  Hint,
  PageId,
  ProjectId,
} from "../../../contracts/Quil-Engine-Contract";
import { hash, fail } from "./disk.ts";

type Route = { pattern: string | null; offset: number; unresolved: boolean };
type Facts = {
  imports: string[];
  names: string[];
  tags: { name: string; from?: string }[];
  routes: Route[];
  states: Hint[];
  animations: Hint[];
  unknown: string[];
};
const literal = (n?: Node | null) =>
  n?.type === "StringLiteral" ? n.value : undefined;
const attr = (n: JSXOpeningElement, key: string) =>
  n.attributes.find((a) => a.type === "JSXAttribute" && a.name.name === key);
function prop(n: ObjectExpression, key: string) {
  for (const item of n.properties)
    if (
      item.type === "ObjectProperty" &&
      !item.computed &&
      (item.key.type === "Identifier" ? item.key.name : literal(item.key)) ===
        key
    )
      return item.value;
}
function path(parent: string | null, child?: string) {
  if (
    parent === null ||
    child === undefined ||
    child.includes("://") ||
    child.includes("..")
  )
    return null;
  return (
    child.startsWith("/")
      ? (parent.startsWith("/#/") ? "/#" : "") + child
      : parent + "/" + child
  ).replace(/\/{2,}/g, "/");
}
export function page(
  project: ProjectId,
  pattern: string | null,
  discovery: PageDefinition["discovery"],
  file?: FileId,
  offset = 0,
  unresolved = false,
): PageDefinition {
  const parameters = Array.from(
    pattern?.matchAll(/:([\w-]+)\??|\*/g) ?? [],
    (m) => m[1] ?? "*",
  );
  return {
    id: hash(
      JSON.stringify([project, pattern, discovery, file, offset]),
    ) as PageId,
    pattern,
    discovery,
    file,
    parameters,
    unresolved: unresolved || pattern === null,
  };
}
export function locationPattern(value: string) {
  if (
    typeof value !== "string" ||
    value.length > 1024 ||
    !/^\/(?!\/)/.test(value) ||
    /[\\\s\x00-\x1f]/.test(value) ||
    value.includes("..")
  )
    fail(
      "INVALID_INPUT",
      "Invalid project location.",
      "Enter a local route beginning with /.",
    );
  // Keep query keys, never their values. Discard arbitrary fragments.
  const [base, fragment] = value.split("#");
  function redact(part: string) {
    const [pathname, query] = part.split("?");
    const keys = [...new URLSearchParams(query).keys()].filter((k) =>
      /^[\w-]{1,48}$/.test(k),
    );
    return pathname + (keys.length ? "?" + keys.join("&") : "");
  }
  return (
    redact(base) + (fragment?.startsWith("/") ? "#" + redact(fragment) : "")
  );
}
export function analyze(name: string, file: FileId, text: string): Facts {
  const facts: Facts = {
    imports: [],
    names: [],
    tags: [],
    routes: [],
    states: [],
    animations: [],
    unknown: [],
  };
  function hint(kind: string, offset: number, motion = false) {
    (motion ? facts.animations : facts.states).push({
      file,
      offset,
      kind,
      status: "detected",
    });
  }
  try {
    if (name.endsWith(".css")) {
      const root = postcss.parse(text);
      root.walkRules((n) => {
        for (const m of n.selector.matchAll(
          /:(hover|focus-visible|focus|active|disabled|checked)\b/g,
        ))
          hint(m[1], n.source!.start!.offset + m.index);
      });
      root.walkDecls((n) => {
        if (/^(transition|animation)(-|$)/.test(n.prop))
          hint(n.prop, n.source!.start!.offset, true);
      });
      root.walkAtRules((n) => {
        if (n.name === "keyframes")
          hint("keyframes", n.source!.start!.offset, true);
      });
      return facts;
    }
    const ast = parse(text, {
      sourceType: "unambiguous",
      plugins: [
        "jsx",
        ...(/\.tsx?$/.test(name) ? ["typescript" as const] : []),
      ],
    });
    const aliases = new Map<string, { name: string; from: string }>();
    for (const stmt of ast.program.body)
      if (stmt.type === "ImportDeclaration") {
        for (const spec of stmt.specifiers) {
          if (
            spec.type === "ImportSpecifier" &&
            spec.imported.type === "Identifier"
          )
            aliases.set(spec.local.name, {
              name: spec.imported.name,
              from: stmt.source.value,
            });
          else if (
            spec.type === "ImportDefaultSpecifier" &&
            stmt.source.value.startsWith(".")
          )
            facts.unknown.push("Default import " + spec.local.name);
        }
      }
    const router = new Map<string, string>();
    for (const stmt of ast.program.body)
      if (
        stmt.type === "ImportDeclaration" &&
        ["react-router", "react-router-dom"].includes(stmt.source.value)
      ) {
        for (const s of stmt.specifiers)
          if (s.type === "ImportSpecifier" && s.imported.type === "Identifier")
            router.set(s.local.name, s.imported.name);
      }
    const paths = new Map<Node, string | null>();
    const arrays = new Map<string, Node>();
    for (const stmt of ast.program.body) {
      if (stmt.type === "VariableDeclaration" && stmt.kind === "const")
        for (const d of stmt.declarations)
          if (d.id.type === "Identifier" && d.init?.type === "ArrayExpression")
            arrays.set(d.id.name, d.init);
    }
    function objectRoutes(array: Node | undefined, parent: string | null) {
      if (array?.type !== "ArrayExpression") {
        facts.unknown.push("Computed route collection");
        return;
      }
      for (const node of array.elements) {
        if (node?.type !== "ObjectExpression") {
          facts.unknown.push("Computed route");
          continue;
        }
        const part = prop(node, "path"),
          children = prop(node, "children");
        const pattern = part ? path(parent, literal(part)) : parent;
        const uncertain =
          !!prop(node, "lazy") ||
          !!prop(node, "loader") ||
          node.properties.some((p) => p.type === "SpreadElement" || p.computed);
        if (
          prop(node, "index") ||
          !children ||
          prop(node, "element") ||
          prop(node, "Component")
        )
          facts.routes.push({
            pattern,
            offset: node.start!,
            unresolved: uncertain || (!part && !prop(node, "index")),
          });
        if (children) objectRoutes(children, pattern);
      }
    }
    traverse(ast, (n, ancestors) => {
      const offset = n.start ?? 0;
      if (
        n.type === "ImportDeclaration" ||
        n.type === "ExportAllDeclaration" ||
        (n.type === "ExportNamedDeclaration" && n.source)
      )
        facts.imports.push(n.source!.value);
      if (n.type === "CallExpression") {
        if (n.callee.type === "Import") {
          const spec = literal(n.arguments[0]);
          if (spec) facts.imports.push(spec);
          facts.unknown.push("Lazy import");
        }
        if (
          n.callee.type === "Identifier" &&
          ["createBrowserRouter", "createHashRouter", "useRoutes"].includes(
            router.get(n.callee.name) ?? "",
          )
        )
          objectRoutes(
            n.arguments[0]?.type === "Identifier"
              ? arrays.get(n.arguments[0].name)
              : n.arguments[0],
            router.get(n.callee.name) === "createHashRouter" ? "/#/" : "/",
          );
      }
      if (
        n.type === "FunctionDeclaration" ||
        n.type === "ClassDeclaration" ||
        (n.type === "VariableDeclarator" &&
          [
            "ArrowFunctionExpression",
            "FunctionExpression",
            "CallExpression",
          ].includes(n.init?.type ?? ""))
      ) {
        if (n.id?.type === "Identifier" && /^[A-Z]/.test(n.id.name))
          facts.names.push(n.id.name);
      }
      if (n.type === "JSXOpeningElement" && n.name.type === "JSXIdentifier") {
        const tag = n.name.name;
        if (/^[A-Z]/.test(tag))
          facts.tags.push(aliases.get(tag) ?? { name: tag });
        if (router.get(tag) === "HashRouter")
          paths.set(ancestors.at(-1)!.node, "/#/");
        if (router.get(tag) === "Route") {
          let parent: string | null = "/";
          for (const { node } of ancestors)
            if (paths.has(node)) parent = paths.get(node)!;
          const p = attr(n, "path");
          const value = p?.type === "JSXAttribute" ? p.value : null;
          const pattern = p
            ? path(
                parent,
                literal(
                  value?.type === "JSXExpressionContainer"
                    ? value.expression
                    : value,
                ),
              )
            : parent;
          paths.set(ancestors.at(-1)!.node, pattern);
          if (
            attr(n, "index") ||
            n.selfClosing ||
            attr(n, "element") ||
            attr(n, "Component")
          )
            facts.routes.push({
              pattern,
              offset,
              unresolved:
                !!attr(n, "lazy") ||
                !!attr(n, "loader") ||
                n.attributes.some((a) => a.type === "JSXSpreadAttribute") ||
                (!p && !attr(n, "index")),
            });
        }
      }
      if (n.type === "JSXAttribute" && n.name.type === "JSXIdentifier") {
        const key = n.name.name;
        if (/^(variant|disabled|checked|aria-[\w-]+|data-state)$/.test(key))
          hint(key, offset);
        if (/^(animate|initial|exit|transition)$/.test(key))
          hint(key, offset, true);
      }
      if (
        n.type === "IfStatement" ||
        n.type === "ConditionalExpression" ||
        (n.type === "LogicalExpression" && n.operator === "&&")
      )
        hint("conditional", offset);
      if (n.type === "ExportNamedDeclaration" && /\.stories\./.test(name))
        hint("story", offset);
    });
  } catch {
    facts.unknown.push("Cannot parse source");
  }
  return facts;
}
export type FileFacts = ReturnType<typeof analyze>;
export function resolveImport(from: string, spec: string, files: Set<string>) {
  const base = posix.join(posix.dirname(from), spec);
  return [
    "",
    ".ts",
    ".tsx",
    ".js",
    ".jsx",
    ".mjs",
    "/index.ts",
    "/index.tsx",
    "/index.js",
    "/index.jsx",
  ]
    .map((ext) => base + ext)
    .filter((f) => files.has(f));
}

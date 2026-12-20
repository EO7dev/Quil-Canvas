import { parse } from "@babel/parser";
import MagicString from "magic-string";
import { traverse } from "@babel/types";
import { posix } from "node:path";
import { randomUUID } from "node:crypto";
import type { Plugin } from "vite";
import type { Id, Span, Source } from "../../../contracts/Quil-Engine-Contract";
import type { Sources } from "../project/sources.ts";
import { refuse } from "../mapping/result.ts";

export interface Site {
  id: Id<"source-site">;
  source: Source;
  tag: string;
  opening: Span;
  component: string | null;
  literal?: Span;
}

// Walk the original AST, never emitted JS. Babel offsets count UTF-16 units.
function instrument(
  source: Source,
  sites: Map<string, Site>,
  calls: Map<string, Invocation[]>,
) {
  const { text, file } = source;
  const ast = parse(text, {
    sourceType: "module",
    plugins: ["jsx", ...(file.match(/\.tsx?$/) ? ["typescript" as const] : [])],
  });
  const code = new MagicString(text);
  // Collect lexical candidates only. Rendering a component never proves
  // which call site supplied its props. Never forward metadata through props.
  const imports = new Map<string, { file: string; name: string }>();
  for (const statement of ast.program.body) {
    if (statement.type !== "ImportDeclaration") continue;
    for (const specifier of statement.specifiers) {
      if (
        specifier.type === "ImportSpecifier" &&
        specifier.imported.type === "Identifier"
      )
        imports.set(specifier.local.name, {
          file: posix.join(posix.dirname(file), statement.source.value),
          name: specifier.imported.name,
        });
    }
  }
  const candidates: Invocation[] = [];
  traverse(ast, (node, parents) => {
    if (node.type !== "JSXElement") return;
    const opening = node.openingElement;
    if (opening.name.type !== "JSXIdentifier") return;
    const tag = opening.name.name;
    if (/^[A-Z]/.test(tag)) {
      const target = imports.get(tag) ?? { file, name: tag };
      candidates.push({
        target,
        file,
        revision: source.revision,
        opening: { start: opening.start!, end: opening.end! },
      });
      return;
    }
    if (!/^[a-z]/.test(tag)) return;
    if (
      opening.attributes.some(
        (a) => a.type === "JSXAttribute" && a.name.name === "data-quil-site",
      )
    )
      refuse(
        "AMBIGUOUS_SOURCE",
        "The source already contains a reserved Quil marker.",
      );
    let component: string | null = null;
    for (const { node: ancestor } of [...parents].reverse()) {
      if (
        ancestor.type !== "VariableDeclarator" &&
        ancestor.type !== "FunctionDeclaration"
      )
        continue;
      if (
        ancestor.id?.type === "Identifier" &&
        /^[A-Z]/.test(ancestor.id.name)
      ) {
        component = ancestor.id.name;
        break;
      }
    }
    const id = randomUUID() as Site["id"];
    const child = node.children.length === 1 ? node.children[0] : null;
    const literal =
      child?.type === "JSXText"
        ? { start: child.start!, end: child.end! }
        : undefined;
    sites.set(id, {
      id,
      source,
      tag: opening.name.name,
      component,
      literal,
      opening: { start: opening.start!, end: opening.end! },
    });
    code.appendLeft(
      opening.end! - (opening.selfClosing ? 2 : 1),
      ' data-quil-site="' + id + '"',
    );
  });
  calls.set(file, candidates);
  return {
    code: code.toString(),
    map: code.generateMap({ hires: true, source: file, includeContent: true }),
  };
}

interface Invocation {
  target: { file: string; name: string };
  file: Source["file"];
  revision: Source["revision"];
  opening: Span;
}

export function developmentPlugin(project: Sources) {
  const calls = new Map<string, Invocation[]>();
  function invocationCandidates(site: Site) {
    return Array.from(calls.values())
      .flat()
      .filter(
        ({ target }) =>
          target.file === site.source.file && target.name === site.component,
      )
      .map(({ file, revision, opening }) => ({
        file,
        revision,
        opening: { ...opening },
      }));
  }
  const sites = new Map<string, Site>();
  const nonce = randomUUID();
  const plugin: Plugin = {
    name: "quil-read-only",
    enforce: "pre",
    apply: "serve",
    transformIndexHtml() {
      return [
        {
          tag: "meta",
          attrs: { name: "quil-session", content: nonce },
          injectTo: "head",
        },
      ];
    },
    transform(code, id) {
      const source = project.byPath.get(id);
      if (!source || source.file.endsWith(".css")) return;
      project.check();
      const original = source.text.replace(/^\uFEFF/, "");
      // Transformed inputs lack a verified offset map. Leave this module
      // unmarked so resolve returns UNMAPPED and the rest of the app can run.
      if (code !== original) return;
      // A UTF-8 BOM is retained in source offsets even when Vite omits it.
      return instrument(source, sites, calls);
    },
  };
  return {
    plugin,
    sites,
    nonce,
    invocationCandidates,
    clear() {
      sites.clear();
      calls.clear();
    },
  };
}

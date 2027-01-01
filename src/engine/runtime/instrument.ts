import {traceProps} from "./probe-props.ts";
import { styleIndex, type StyleDefinition } from "./css-in-js.ts";
import { callerIndex, type Callers } from "./callers.ts";
import { utilityIndex } from "./tailwind.ts";
import { moduleIndex } from "./modules.ts";
import { componentName, traceIndex, type Chain } from "./trace.ts";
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
  // Decoded JSXText from the original parser (never compiler output or DOM).
  literalValue?: string;
  classes?: Span;
  style?: StyleDefinition;
  trace: { build: Chain; ranges: Span[] };
}

// Walk the original AST, never emitted JS. Babel offsets count UTF-16 units.
function instrument(
  source: Source,
  sites: Map<string, Site>,
  calls: Map<string, Invocation[]>,
  input: string,
  callers: Callers | undefined,
  adapter: ReturnType<typeof styleIndex> | undefined,
  marker: ((source: Source, opening: number) => Site["id"]) | undefined,
  readOnly: boolean,
  chain: {
    record: Chain;
    resolve?: (span: Span, component: string | null) => Span[];
  },
) {
  const { text, file } = source;
  const ast = parse(text, {
    sourceType: "module",
    plugins: ["jsx", ...(file.match(/\.tsx?$/) ? ["typescript" as const] : [])],
  });
  const code = readOnly ? undefined : new MagicString(input);
  const bom = text === input ? 0 : 1;
  const collected: Site[] = [];
  const styled = chain.record.stages.length
    ? undefined
    : adapter?.collect(source, ast);
  if (code && !chain.record.stages.length)
    callers?.collect(source, ast, code, bom, styled);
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
    if(code && marker && !chain.record.stages.length && !chain.resolve &&
       (opening.name.type==="JSXMemberExpression"||opening.name.type==="JSXIdentifier"&&/^[A-Z]/.test(opening.name.name))){
      traceProps(code,opening,marker(source,opening.start!),bom);
    }
    if (opening.name.type !== "JSXIdentifier") return;
    const style = styled?.get(opening.start!);
    const tag = style?.tag ?? opening.name.name;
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
    const component = componentName(parents);
    const id = marker?.(source, opening.start!) ?? (randomUUID() as Site["id"]);
    const child = node.children.length === 1 ? node.children[0] : null;
    const literal =
      child?.type === "JSXText"
        ? { start: child.start!, end: child.end! }
        : undefined;
    const element = { start: node.start!, end: node.end! };
    const ranges = chain.resolve
      ? chain.resolve(element, component)
      : [element];
    const attrs = opening.attributes.filter(
      (a) => a.type === "JSXSpreadAttribute" || a.name.name === "className",
    );
    const attr =
      attrs.length === 1 && attrs[0].type === "JSXAttribute"
        ? attrs[0].value
        : null;
    const classes =
      attr?.type === "StringLiteral" &&
      text.slice(attr.start! + 1, attr.end! - 1) === attr.value
        ? { start: attr.start! + 1, end: attr.end! - 1 }
        : undefined;
    collected.push({
      classes,
      trace: { build: chain.record, ranges },
      id,
      source,
      tag,
      style,
      component,
      literal,
      ...(child?.type==="JSXText"?{literalValue:child.value}:{}),
      opening: { start: opening.start!, end: opening.end! },
    });
    code?.appendLeft(
      opening.end! +
        (chain.resolve
          ? ranges[ranges.length - 1].start - element.start
          : -bom) -
        (opening.selfClosing ? 2 : 1),
      ' data-quil-site="' + id + '"',
    );
  });
  for (const site of collected) sites.set(site.id, site);
  calls.set(file, candidates);
  if (!code) return;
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

export function developmentPlugin(
  project: Sources,
  styles = false,
  entry?: string,
  react = false,
  cssInJs = false,
  marker?: (source: Source, opening: number) => Site["id"],
  readOnly = false,
) {
  const adapter = cssInJs ? styleIndex(project) : undefined;
  const callers = react ? callerIndex(project) : undefined;
  const utilities = entry ? utilityIndex(project, entry) : undefined;
  const modules = styles ? moduleIndex(project) : undefined;
  const calls = new Map<string, Invocation[]>();
  const traces = traceIndex(project);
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
    resolveId(id) {
      return callers?.resolveId(id);
    },
    load(id) {
      return callers?.load(id);
    },
    configResolved(config) {
      traces.configure(config);
      adapter?.configure(config);
      modules?.configure(config);
      utilities?.configure(config);
    },
    handleHotUpdate({ file }) {
      if (
        project.byPath.has(file) ||
        project.inputs.some(
          (s) =>
            posix.join(project.directory.replaceAll("\\", "/"), s.file) ===
            file,
        )
      )
        traces.invalidate();
    },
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
      if (this?.environment?.name === "client") utilities?.capture(id, code);
      const source = project.byPath.get(id);
      if (!source || source.file.endsWith(".css")) return;
      project.check();
      const environment = this?.environment?.name ?? "client";
      if (environment !== "client") return;
      const chain = traces.take(source, id, code, environment);
      if (!chain) return;
      try {
        return instrument(
          source,
          sites,
          calls,
          code,
          callers,
          adapter,
          marker,
          readOnly,
          chain,
        );
      } catch (error) {
        if (!chain.resolve) throw error;
        chain.record.error =
          error instanceof Error ? error.message : "unverified JSX";
        // Discard this whole module's tentative sites on any gap.
        return;
      }
    },
  };
  return {
    plugin,
    modules,
    utilities,
    callers,
    sites,
    nonce,
    invocationCandidates,
    get usesStyled() { return adapter?.usesStyled; },
    callsFor: (file: string) => calls.get(file) ?? [],
    trackTransform: traces.trackTransform,
    traceFor: traces.inspect,
    clear() {
      callers?.clear();
      traces.clear();
      sites.clear();
      calls.clear();
    },
  };
}

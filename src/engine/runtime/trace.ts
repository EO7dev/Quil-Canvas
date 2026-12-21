import { createHash, randomUUID } from "node:crypto";
import { decode, encode } from "@jridgewell/sourcemap-codec";
import { parse } from "@babel/parser";
import { traverse, type Node } from "@babel/types";
import type { Plugin, ResolvedConfig } from "vite";
import type { Source, Span } from "../../../contracts/Quil-Engine-Contract";
import type { Sources } from "../project/sources.ts";

const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
export interface Stage {
  name: string;
  input: string;
  output: string;
  map: string;
}
export interface Chain {
  file: string;
  revision: string;
  generation: string;
  environment: string;
  config: string;
  stages: Stage[];
  error?: string;
}
export interface Step {
  name: string;
  before: string;
  after: string;
  map: unknown;
  // An optional deterministic manifest for a single compiler banner.
  banner?: string;
}

function lines(value: string) {
  const starts = [0];
  for (let i = 0; i < value.length; i++)
    if (value[i] === "\n") starts.push(i + 1);
  return starts;
}
function fail(reason: string): never {
  throw Error(reason);
}

// Do not ask a nearest-segment API for a value. Verify exact, injective
// high-resolution segments, and never read a URL or a path from a source map.
function positions(id: string, step: Step) {
  const { before, after, map, banner } = step;
  const forward = new Map<number, number>();
  if (
    banner !== undefined &&
    (!/^\/\/[^\r\n]*\n$/.test(banner) || banner + before !== after)
  )
    fail("conflicting banner");
  if (map == null) {
    if (banner === undefined) fail("missing map");
    return (offset: number) => offset + banner.length;
  }
  const raw = typeof map === "string" ? JSON.parse(map) : map;
  if (
    !raw ||
    raw.version !== 3 ||
    raw.sections ||
    raw.sourceRoot ||
    !Array.isArray(raw.sources) ||
    raw.sources.length !== 1 ||
    raw.sources[0] !== id
  )
    fail("source identity");
  if (
    !Array.isArray(raw.sourcesContent) ||
    raw.sourcesContent.length !== 1 ||
    raw.sourcesContent[0] !== before
  )
    fail("stale input");
  if (
    typeof raw.mappings !== "string" ||
    !raw.mappings ||
    raw.mappings.length > 8_000_000 ||
    !/^[a-zA-Z0-9+/,;]+$/.test(raw.mappings)
  )
    fail("invalid map");
  const decoded = decode(raw.mappings);
  const src = lines(before),
    out = lines(after);
  if (decoded.length > out.length || encode(decoded) !== raw.mappings)
    fail("malformed segments");
  for (const [line, segments] of decoded.entries()) {
    let previous = -1;
    for (const seg of segments) {
      const col = seg[0];
      if (col <= previous || out[line] + col >= (out[line + 1] ?? after.length))
        fail("invalid column");
      previous = col;
      if (seg.length === 1) continue;
      const [, source, row, column] = seg;
      if (
        source !== 0 ||
        row < 0 ||
        row >= src.length ||
        column < 0 ||
        src[row] + column >= (src[row + 1] ?? before.length)
      )
        fail("invalid origin");
      const a = src[row] + column,
        b = out[line] + col;
      if (forward.has(a)) fail("duplicate mapping");
      if (banner !== undefined && b !== a + banner.length)
        fail("manifest disagreement");
      forward.set(a, b);
    }
  }
  return (offset: number) => forward.get(offset);
}

export function componentName(parents: readonly { node: Node }[]) {
  for (const { node } of [...parents].reverse()) {
    if (
      node.type !== "VariableDeclarator" &&
      node.type !== "FunctionDeclaration"
    )
      continue;
    if (node.id?.type === "Identifier" && /^[A-Z]/.test(node.id.name))
      return node.id.name;
  }
  return null;
}

export function verifySteps(
  source: Source,
  id: string,
  steps: Step[],
  code: string,
) {
  const initial =
    steps[0]?.before === source.text
      ? source.text
      : source.text.replace(/^\uFEFF/, "");
  let text = initial;
  const links = steps.map((step) => {
    if (step.before !== text) fail(step.name + ": unrecorded transform");
    text = step.after;
    try {
      return positions(id, step);
    } catch (error) {
      if (error instanceof SyntaxError) throw error;
      throw Error(
        step.name +
          ": " +
          (error instanceof Error ? error.message : "invalid metadata"),
      );
    }
  });
  if (text !== code) fail("unverified final output");
  // A copied string in a comment, or two identical JSX islands, cannot
  // establish the owner. Require one exact complete JSX element at each step.
  const nodes = new Map<number, { end: number; component: string | null }>();
  const ast = parse(code, {
    sourceType: "module",
    plugins: [
      "jsx",
      ...(source.file.match(/\.tsx?$/) ? ["typescript" as const] : []),
    ],
  });
  traverse(ast, (node, parents) => {
    if (node.type === "JSXElement")
      nodes.set(node.start!, {
        end: node.end!,
        component: componentName(parents),
      });
  });
  return (span: Span, component: string | null = null) => {
    const offset = source.text.length - initial.length;
    const literal = source.text.slice(span.start, span.end);
    let start = span.start - offset;
    const ranges = [span];
    for (const [i, lookup] of links.entries()) {
      const generated = lookup(start);
      if (generated === undefined) fail(steps[i].name + ": unmapped start");
      const { before, after } = steps[i];
      if (
        before.indexOf(literal) !== before.lastIndexOf(literal) ||
        after.indexOf(literal) !== generated ||
        after.lastIndexOf(literal) !== generated
      )
        fail(steps[i].name + ": ambiguous or changed JSX");
      for (let j = 0; j < literal.length; j++) {
        if (literal[j] !== "\n" && lookup(start + j) !== generated + j)
          fail(steps[i].name + ": non-contiguous range");
      }
      start = generated;
      ranges.push({ start, end: start + literal.length });
    }
    const node = nodes.get(start);
    if (
      !node ||
      node.end !== start + literal.length ||
      node.component !== component
    )
      fail("JSX boundary mismatch");
    return ranges;
  };
}

export interface Transformed {
  code: string;
  map: string | null;
  banner?: string;
}
type Transform = (
  code: string,
  id: string,
) => Transformed | null | Promise<Transformed | null>;

export function traceIndex(project: Sources) {
  const generation = randomUUID();
  const pending = new Map<string, Step[]>();
  const records = new Map<string, Chain>();
  let config = "direct";
  const invalidate = () => project.invalidateBuild();
  function configure(c: ResolvedConfig) {
    const fingerprint = () =>
      digest(
        JSON.stringify({
          root: c.root,
          mode: c.mode,
          base: c.base,
          plugins: c.plugins.map((p) => p.name),
          alias: c.resolve.alias.map((a) => [String(a.find), a.replacement]),
          transformer: c.css.transformer,
          jsx: c.oxc && c.oxc.jsx,
          define: c.define,
          inputs: project.inputs.map(({ file, revision }) => [file, revision]),
        }),
      );
    if (config !== "direct") invalidate();
    config = fingerprint();
    const baseline = config;
    project.validateEnvironment(() => baseline === fingerprint());
  }
  // Opt in one supported compiler adapter at a time. Preserve application
  // transforms in production while never collecting production metadata.
  function trackTransform(name: string, transform: Transform): Plugin {
    return {
      name,
      enforce: "pre",
      async transform(code, id) {
        const source = project.byPath.get(id);
        const tracked =
          source &&
          !source.file.endsWith(".css") &&
          this.environment.mode === "dev" &&
          this.environment.name === "client";
        if (tracked) project.check();
        const result = await transform(code, id);
        if (!result) return;
        if (tracked) {
          project.check();
          const list = pending.get(id) ?? [];
          list.push({
            name,
            before: code,
            after: result.code,
            map: structuredClone(result.map),
            banner: result.banner,
          });
          pending.set(id, list);
        }
        return { code: result.code, map: result.map };
      },
    };
  }
  function take(source: Source, id: string, code: string, environment: string) {
    const steps = pending.get(id) ?? [];
    pending.delete(id);
    const record: Chain = {
      file: source.file,
      revision: source.revision,
      generation,
      config,
      environment,
      stages: steps.map((step) => ({
        name: step.name,
        input: digest(step.before),
        output: digest(step.after),
        map: digest(JSON.stringify([step.map, step.banner])),
      })),
    };
    const previous = records.get(source.file);
    if (
      previous &&
      JSON.stringify(previous.stages) !== JSON.stringify(record.stages)
    ) {
      invalidate();
      project.check();
    }
    records.set(source.file, record);
    if (
      !steps.length &&
      (code === source.text || code === source.text.replace(/^\uFEFF/, ""))
    )
      return { record };
    try {
      return { record, resolve: verifySteps(source, id, steps, code) };
    } catch (error) {
      record.error =
        error instanceof Error ? error.message : "malformed metadata";
      return null;
    }
  }
  return {
    trackTransform,
    take,
    configure,
    invalidate,
    inspect: (file: string) => {
      project.check();
      return structuredClone(records.get(file));
    },
    clear() {
      pending.clear();
      records.clear();
    },
  };
}

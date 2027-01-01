import postcss from "postcss";
import type { Declaration, Rule } from "postcss";
import type {
  Property,
  Source,
  Span,
} from "../../../contracts/Quil-Engine-Contract";
import type { Evidence } from "../inspection/browser.ts";
import { refuse } from "./result.ts";

function ambiguous(): never {
  return refuse(
    "AMBIGUOUS_SOURCE",
    "Cannot prove which authored declaration owns this property.",
    "Inspect the active rules and use a direct declaration.",
  );
}
function opaqueRule(property: string): never {
  return refuse(
    "UNSUPPORTED",
    "An unverified stylesheet may control " + property + ".",
    "Inspect the matching rule and enable its original project source.",
  );
}
function unsupported(): never {
  return refuse(
    "UNSUPPORTED",
    "Style comes from an unsupported stylesheet or cascade feature.",
    "Select an element using plain project CSS.",
  );
}

// Accept only plain type, class, ID, universal, descendant and child selectors.
// Lists are expanded by the probe. No guessing specificity for functional selectors.
function specificity(selector: string) {
  selector = selector
    .replace(/\\:/g, "_")
    .replace(/:root(?![a-zA-Z0-9_-])/g, ".root");
  if (!/^[a-zA-Z0-9_#. *>-]+$/.test(selector)) return unsupported();
  const parts = selector.split(/[ >]+/);
  return [
    (selector.match(/#/g) || []).length,
    (selector.match(/\./g) || []).length,
    parts.filter((part) => /^[a-zA-Z_-]/.test(part)).length,
  ];
}
function affects(name: string, property: string) {
  if (name === property || name === "all") return true;
  switch (property) {
    case "padding":
      return name.startsWith("padding-");
    case "border-radius":
      return /^border-.*-radius$/.test(name);
    case "width":
    case "height":
      return ["block-size", "inline-size"].includes(name);
    case "justify-self":
      return name === "place-self";
    default:
      return false;
  }
}
interface Candidate {
  sheet: string;
  layer: string | null;
  conditions: string[];
  selector: string;
  source: Source;
  decl: Declaration;
  priority: number[];
}
function outranks(a: Candidate, b: Candidate) {
  for (let i = 0; i < a.priority.length; i++) {
    if (a.priority[i] !== b.priority[i]) return a.priority[i] > b.priority[i];
  }
  return true; // Last declaration in stylesheet order wins a tie.
}
function valueSpan(
  source: Source,
  decl: Declaration,
  property: Property,
): Span {
  const value = decl.value;
  if (/^(inherit|unset|revert|revert-layer|initial)$/.test(value))
    return unsupported();
  if (/var\(|calc\(|env\(/.test(value))
    return refuse(
      "DYNAMIC_SOURCE",
      "Value is computed from an expression.",
      "Inspect the expression at its origin.",
    );
  if (
    property === "justify-self"
      ? !/^(start|center|end)$/.test(value)
      : !/^(?:\d+(?:\.\d+)?|\.\d+)px$/.test(value)
  )
    return unsupported();
  return rawSpan(source, decl);
}
export function rawSpan(source: Source, decl: Declaration) {
  const value = decl.value;
  const offset = decl.source?.start?.offset;
  if (offset === undefined || !decl.raws.between || decl.raws.value)
    return ambiguous();
  const start =
    offset +
    decl.prop.length +
    decl.raws.between.length +
    (source.text.startsWith("\uFEFF") ? 1 : 0);
  if (source.text.slice(start, start + value.length) !== value)
    return ambiguous();
  return { start, end: start + value.length };
}
export type CascadeOptions = {
  scope?: object;
  winner?: (w: Pick<Candidate, "conditions" | "layer">) => void;
};
type CachedRules = {
  text: string;
  revision: string;
  contexts: boolean;
  rules: Rule[];
};
const shapes = new WeakMap<Rule, { selectors: number; escaped: boolean }>();
const sheets = new WeakMap<object, Map<string, CachedRules>>();

export function rank(
  data: Evidence,
  property: string,
  sources: readonly Source[],
  modules?: Map<string, import("../runtime/modules.ts").ModuleSheet>,
  scope?: object,
) {
  if (data.blocked === "UNSUPPORTED") return unsupported();
  if (data.blocked) return ambiguous();
  const opaque = (id: string) =>
    data.opaque[id]?.some((name) => affects(name, property));
  const animated = (id: string) =>
    data.animated[id]?.some((name) => affects(name, property));
  const winners = new Map<string, Candidate>();
  const mayInherit = new Set<string>();
  const uncertain = new Set<string>();
  const matched = new Map<Declaration, Set<string>>();
  const cache = new Map<string, Rule[]>();
  function rulesFor(file: string): Rule[] {
    const existing = cache.get(file);
    if (existing) return existing;
    const source = sources.find((s) => s.file === file);
    if (!source) return unsupported();
    const pool = scope && (sheets.get(scope) ?? new Map<string, CachedRules>());
    const prior = pool?.get(file);
    if (
      prior &&
      prior.revision === source.revision &&
      prior.text === source.text &&
      prior.contexts === !!data.contexts
    ) {
      pool!.delete(file);
      pool!.set(file, prior);
      cache.set(file, prior.rules);
      return prior.rules;
    }
    const rules: Rule[] = [];
    try {
      const root = postcss.parse(source.text, { from: undefined });
      root.walkAtRules((at) => {
        if (
          !(data.contexts && at.name === "property") &&
          !["media", "layer"].includes(at.name)
        )
          unsupported();
      });
      root.walkRules((rule) => {
        rules.push(rule);
      });
    } catch {
      return unsupported();
    }
    // Only the immutable authored structure survives. Matches, priorities,
    // media, animation, overrides and affected instances are fresh each call.
    if (scope && pool && source.text.length <= 256000 && rules.length <= 6000) {
      pool.delete(file);
      pool.set(file, {
        text: source.text,
        revision: source.revision,
        contexts: !!data.contexts,
        rules,
      });
      sheets.set(scope, pool);
      let total = 0;
      for (const r of pool.values())
        total += r.text.length + r.rules.length * 128;
      for (const [key, item] of pool) {
        if (pool.size <= 16 && total <= 1500000) break;
        pool.delete(key);
        total -= item.text.length + item.rules.length * 128;
      }
    }
    cache.set(file, rules);
    return rules;
  }
  for (const sheet of data.sheets) {
    const module = modules?.get(sheet.file);
    if (sheet.file.endsWith(".module.css") && !module) return unsupported();
    const rules = module
      ? module.origins.map((o) => rulesFor(o.file)[o.index])
      : rulesFor(sheet.file);
    if (rules.length !== sheet.rules.length) return ambiguous();
    rules.forEach((rule, i) => {
      const source = sources.find(
        (s) => s.file === (module?.origins[i].file ?? sheet.file),
      );
      if (!source || !rule) return ambiguous();
      const { active, matches, accepted, important, layer } = sheet.rules[i];
      if (!active) return;
      let shape = shapes.get(rule);
      if (!shape) {
        shape = {
          selectors: rule.selectors.length,
          escaped: rule.nodes.some(
            (d) => d.type === "decl" && d.prop.includes("\\"),
          ),
        };
        shapes.set(rule, shape);
      }
      if (shape.selectors !== matches.length) return ambiguous();
      // Even an unmatched rule may reject the proof for escaped properties
      // or invalid layer evidence. Keep those cases on the full path.
      if (
        !shape.escaped &&
        layer === null &&
        !matches.some((m) => m.ids.length)
      )
        return;
      const conditions: string[] = [];
      let ancestor = rule.parent;
      while (ancestor?.type === "atrule") {
        if (ancestor.name === "media") conditions.push(ancestor.params);
        ancestor = ancestor.parent as typeof ancestor;
      }
      const declarations = rule.nodes.filter(
        (d) =>
          d.type === "decl" &&
          (d.prop.startsWith("--") ? d.prop : d.prop.toLowerCase()) ===
            property,
      );
      // CSSOM drops invalid declarations and collapses fallbacks. Without
      // an exact declaration position there is no safe source binding.
      const dropped =
        declarations.length > 0 &&
        (declarations.length !== 1 ||
          !accepted.includes(property) ||
          (declarations[0].type === "decl" &&
            Boolean(declarations[0].important) !==
              important.includes(property)));
      for (const decl of rule.nodes) {
        if (decl.type !== "decl") continue;
        if (decl.prop.includes("\\")) return unsupported();
        const name = decl.prop.startsWith("--")
          ? decl.prop
          : decl.prop.toLowerCase();
        if (!affects(name, property)) continue;
        const order =
          layer === null ? data.layers.length : data.layers.indexOf(layer);
        if (order < 0) return unsupported();
        for (const match of matches) {
          if (!match.ids.length) continue;
          const priority = [
            Number(decl.important === true),
            decl.important ? -order : order,
            ...specificity(match.selector),
          ];
          const targets = matched.get(decl) ?? new Set<string>();
          matched.set(decl, targets);
          const candidate = {
            source,
            decl,
            priority,
            layer,
            conditions,
            selector: match.selector,
            sheet: sheet.file,
          };
          for (const id of match.ids) {
            if (dropped || name !== property) uncertain.add(id);
            if (/inherit|var\(|env\(|revert|\\/i.test(decl.value))
              mayInherit.add(id);
            targets.add(id);
            const previous = winners.get(id);
            if (!previous || outranks(candidate, previous))
              winners.set(id, candidate);
          }
        }
      }
    });
  }
  // Explicit inherit follows the nearest ancestor's winning declaration.
  // None of the MVP properties inherit implicitly. Never invent an owner.
  function owner(start: string) {
    let id: string | undefined = start;
    while (id) {
      if (opaque(id)) return opaqueRule(property);
      if (
        uncertain.has(id) ||
        animated(id) ||
        data.overrides[id]?.some((p) => affects(p, property))
      )
        return ambiguous();
      const rule = winners.get(id);
      if (
        property.startsWith("--") ||
        rule?.decl.value.toLowerCase() !== "inherit"
      )
        return rule;
      id = data.parents[id];
    }
  }
  return { owner, winners, matched, uncertain, opaque, animated, mayInherit };
}
export function cascade(
  data: Evidence,
  property: Property,
  sources: readonly Source[],
  options?: CascadeOptions,
) {
  const { owner, winners, matched, uncertain, opaque, animated, mayInherit } =
    rank(data, property, sources, undefined, options?.scope);
  const winner = owner(data.instance);
  if (!winner)
    refuse(
      "UNMAPPED",
      "No direct CSS declaration was found.",
      "Select a property set in an approved stylesheet.",
    );
  const { source, decl } = winner;
  // CSSOM supplies full mounted impact. On Electron, also require the
  // browser's matched declaration at the exact authored position.
  if (data.chromium) {
    const trace = data.chromium;
    let id = data.instance;
    let depth = 0;
    while (true) {
      const rule = winners.get(id);
      const matched = depth === 0 ? trace.matched : trace.inherited[depth - 1];
      const loc = rule?.decl.source?.start;
      if (!matched || !rule || !loc) return ambiguous();
      let found = false;
      for (const evidence of matched.rules) {
        const entries = evidence.properties.filter((p) =>
          affects(p.name, property),
        );
        if (!entries.length) continue;
        if (
          evidence.origin !== "regular" ||
          evidence.scoped ||
          !evidence.sheet ||
          !trace.files[evidence.sheet]
        )
          return unsupported();
        if (
          trace.files[evidence.sheet] === rule.source.file &&
          entries.some(
            (p) =>
              p.name === property &&
              p.range?.startLine === loc.line - 1 &&
              p.range.startColumn === loc.column - 1 &&
              !!p.important === !!rule.decl.important,
          )
        )
          found = true;
      }
      if (!found) return ambiguous();
      if (rule === winner) break;
      id = data.parents[id];
      depth++;
    }
  }
  for (const id of matched.get(decl) ?? [])
    if (uncertain.has(id) || opaque(id)) return ambiguous();
  const span = valueSpan(source, decl, property);
  const affected = Array.from(winners.keys()).filter((id) => {
    const candidate = winners.get(id)!;
    if (
      candidate.decl !== decl &&
      candidate.decl.value.toLowerCase() !== "inherit"
    )
      return false;
    return owner(id)?.decl === decl;
  });
  // A child may inherit via an inline override even without a rule of its
  // own. Do not undercount impact when inheritance cannot be ruled out.
  const impact = new Set(affected);
  for (const [child, parent] of Object.entries(data.parents)) {
    if (!impact.has(parent)) continue;
    const value = winners.get(child)?.decl.value;
    if (
      opaque(child) ||
      (uncertain.has(child) && mayInherit.has(child)) ||
      animated(child) ||
      data.overrides[child]?.some((name) => affects(name, property)) ||
      (value && /var\(|env\(|revert|\\/i.test(value))
    )
      return ambiguous();
  }
  options?.winner?.({ conditions: winner.conditions, layer: winner.layer });
  return { source, span, affected };
}

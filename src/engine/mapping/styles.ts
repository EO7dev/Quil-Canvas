import type { Source, Property } from "../../../contracts/Quil-Engine-Contract";
import type { Evidence } from "../inspection/browser.ts";
import type { ModuleSheet } from "../runtime/modules.ts";
import { rank, rawSpan } from "./cascade.ts";
import { refuse } from "./result.ts";

type Winner = NonNullable<ReturnType<ReturnType<typeof rank>["owner"]>>;
function location(rule: Winner) {
  const { source, decl, layer, conditions, selector } = rule;
  return {
    file: source.file,
    revision: source.revision,
    ...rawSpan(source, decl),
    property: decl.prop,
    value: decl.value,
    selector,
    layer,
    conditions,
  };
}
type Origin = ReturnType<typeof location>;
interface Token {
  name: string;
  context: string | null;
  selected: string;
  value: string | null;
  owner: Origin | null;
}
export interface Inventory {
  instance: string;
  page: readonly string[];
  global: readonly string[];
}
function unsupported(message: string): never {
  return refuse(
    "UNSUPPORTED",
    message,
    "Inspect the original expression and its active theme. Keep this property read-only.",
  );
}
function key(o: Origin) {
  return JSON.stringify([o.file, o.revision, o.start, o.end]);
}

export function explain(
  data: Evidence,
  property: Property,
  sources: Source[],
  modules: Map<string, ModuleSheet>,
  inventory?: Inventory,
) {
  const contexts = data.contexts;
  if (!contexts) return unsupported("Missing style contexts.");
  const rules = rank(data, property, sources, modules);
  const winner = rules.owner(data.instance);
  if (!winner)
    return refuse(
      "UNMAPPED",
      "There is no verified declaration for this property.",
    );
  const cache = new Map<string, ReturnType<typeof rank>>();
  const labels = new Set<string>();
  function label(id: string) {
    const node = contexts![id];
    return node.root ? ":root" : node.domId || id;
  }
  for (const id of Object.keys(contexts)) {
    if (labels.has(label(id)))
      return refuse(
        "AMBIGUOUS_SOURCE",
        "Duplicate DOM IDs prevent reliable impact inspection.",
      );
    labels.add(label(id));
  }
  function evaluate(id: string, rule: Winner) {
    const tokens: Token[] = [];
    const fallbacks: string[] = [];
    const active = new Set<string>();
    function resolve(
      input: string,
      at: string,
      origin: Origin,
      depth: number,
    ): { value: string; literal: Origin } | null {
      if (depth > 32 || tokens.length > 64)
        return unsupported("Token dependency limit reached.");
      if (/^(?:\d+(?:\.\d+)?|\.\d+)px$/.test(input))
        return { value: input, literal: origin };
      const match = /^var\(\s*(--[A-Za-z_][\w-]*)\s*(?:,\s*(.+?))?\s*\)$/.exec(
        input,
      );
      if (!match)
        return unsupported("Unverified or invalid token substitution.");
      // A second var() or a trailing function is a different CSS grammar.
      let nesting = 0;
      for (let i = 0; i < input.length; i++) {
        if (input[i] === "(") nesting++;
        if (input[i] === ")" && --nesting === 0 && i !== input.length - 1)
          return unsupported(
            "Compound token expressions require separate proof.",
          );
      }
      if (nesting !== 0) return unsupported("Invalid token expression.");
      const [, name, fallback] = match;
      if (data.registered?.includes(name))
        return unsupported(
          "Registered custom property " +
            name +
            " requires registration evidence.",
        );
      if (!cache.has(name)) cache.set(name, rank(data, name, sources, modules));
      const ranked = cache.get(name)!;
      let context: string | undefined = at;
      let declaration: Winner | undefined;
      const seen = new Set<string>();
      while (context) {
        if (seen.has(context)) return unsupported("Invalid inheritance path.");
        seen.add(context);
        declaration = ranked.owner(context);
        if (declaration) break;
        context = data.parents[context];
      }
      const value = contexts![at].tokens[name];
      const token: Token = {
        name,
        context: context ? label(context) : null,
        selected: contexts![id].tokens[name],
        owner: declaration ? location(declaration) : null,
        value: null,
      };
      tokens.push(token);
      let result: { value: string; literal: Origin } | null = null;
      if (
        declaration &&
        context &&
        token.owner &&
        token.owner.value !== "initial"
      ) {
        const identity = JSON.stringify([context, name]);
        if (active.has(identity))
          return unsupported("Cyclic custom property " + name + ".");
        active.add(identity);
        result = resolve(token.owner.value, context, token.owner, depth + 1);
        active.delete(identity);
      }
      token.value = result?.value ?? null;
      if (
        [...seen].some((node) => contexts![node].tokens[name] !== value) ||
        value !== (token.value ?? "")
      )
        return unsupported(
          "Computed token differs from the authored chain for " + name + ".",
        );
      if (!result && fallback !== undefined) {
        fallbacks.push(name);
        const start =
          origin.start + input.indexOf(fallback, input.indexOf(",") + 1);
        return resolve(
          fallback,
          at,
          { ...origin, start, end: start + fallback.length, value: fallback },
          depth + 1,
        );
      }
      return result;
    }
    const owner = location(rule);
    let at = id;
    while (rules.winners.get(at)?.decl !== rule.decl) {
      if (!data.parents[at]) return unsupported("Missing inheritance context.");
      at = data.parents[at];
    }
    const result = resolve(owner.value, at, owner, 0);
    if (!result)
      return unsupported("Missing custom property and no valid fallback.");
    return { owner, ...result, tokens, fallbacks };
  }
  const selected = evaluate(data.instance, winner);
  const candidates = new Map<
    string,
    { source: Origin; affected: string[]; uses: string[] }
  >();
  const unresolved: string[] = [];
  const overrides: string[] = [];
  // Include the active consumer, every traversed declaration (even initial)
  // and the precise literal, which can be inside a fallback expression.
  function paths(r: ReturnType<typeof evaluate>) {
    const paths = [r.owner, r.literal];
    for (const token of r.tokens) if (token.owner) paths.push(token.owner);
    return new Map(paths.map((s) => [key(s), s]));
  }
  for (const [k, source] of paths(selected))
    candidates.set(k, { source, affected: [], uses: [] });
  for (const [id, rule] of rules.winners) {
    const name = label(id);
    if (data.overrides[id]?.includes(property)) {
      overrides.push(name);
      continue;
    }
    if (rule.decl !== winner.decl && rules.matched.get(winner.decl)?.has(id))
      overrides.push(name);
    try {
      const actual = rules.owner(id);
      if (!actual) continue;
      for (const k of paths(evaluate(id, actual)).keys())
        candidates.get(k)?.affected.push(name);
    } catch (error) {
      if (!(error instanceof Error && "fault" in error)) throw error;
      unresolved.push(name);
    }
  }
  for (const candidate of candidates.values()) {
    if (!candidate.source.property.startsWith("--")) continue;
    const name = candidate.source.property;
    for (const source of sources) {
      if (!source.file.endsWith(".css")) continue;
      for (const m of source.text.matchAll(/var\(\s*(--[\w-]+)/g)) {
        if (m[1] === name) candidate.uses.push(source.file + "@" + m.index);
      }
    }
  }
  const scopes = impact(
    inventory,
    label(data.instance),
    [...candidates.values()],
    unresolved,
    overrides,
    selected,
  );
  return {
    ...selected,
    computed: data.computed[property],
    exports: modules.get(winner.sheet)?.exports,
    theme: Object.values(contexts).flatMap((c) => (c.theme ? [c.theme] : [])),
    layers: data.layers,
    readOnly: true,
    layoutPermission: false,
    candidates: [...candidates.values()],
    overrides,
    unresolved,
    scopes,
    coverage:
      "Mounted CSS consumers only. Other routes, runtime registrations and future data require independent verification.",
  };
}

function impact(
  inventory: Inventory | undefined,
  id: string,
  candidates: { source: Origin; affected: string[]; uses: string[] }[],
  unknown: string[],
  overrides: string[],
  selected: { owner: Origin; literal: Origin },
) {
  const same = (a: readonly string[], b: readonly string[]) =>
    a.length === b.length &&
    new Set(a).size === a.length &&
    a.every((i) => b.includes(i));
  const valid =
    inventory &&
    inventory.instance === id &&
    inventory.page.includes(id) &&
    inventory.page.every((i) => inventory.global.includes(i));
  return (["instance", "page", "global"] as const).map((scope) => {
    const expected = valid
      ? scope === "instance"
        ? [id]
        : [...inventory[scope]]
      : [];
    const matches = candidates.filter(({ source, affected, uses }) => {
      if (!same(expected, affected) || uses.length > 1) return false;
      if (scope === "global")
        return (
          key(source) === key(selected.literal) &&
          key(selected.owner) !== key(selected.literal) &&
          !source.property.startsWith("--")
        );
      return (
        source.property.startsWith("--") &&
        source.selector !== ":root" &&
        uses.length === 1
      );
    });
    const reason = !valid
      ? "Missing independent component and page inventory."
      : unknown.length
        ? "Some consumer contexts could not be verified."
        : overrides.some((i) => expected.includes(i))
          ? "An override prevents complete coverage."
          : matches.length !== 1
            ? "No unique declaration covers exactly these uses. Check missing, shared or unrelated consumers."
            : "Observed coverage matches. Route and component ownership still need confirmation.";
    return {
      scope,
      expected,
      source:
        valid &&
        !unknown.length &&
        !overrides.some((i) => expected.includes(i)) &&
        matches.length === 1
          ? matches[0].source
          : null,
      reason,
      enabled: false,
    };
  });
}

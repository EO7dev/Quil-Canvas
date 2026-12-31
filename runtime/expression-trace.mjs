// Inspect only syntax. Never run project functions, getters, hooks or imports.
import { resolveImport } from "../src/engine/project/analysis.ts";
const unknown = Symbol("runtime");
const key = (n) => n?.name ?? n?.value;
const safe = (k) =>
  typeof k === "string" &&
  !["constructor", "prototype", "__proto__"].includes(k);
const scalar = (v) => ["number", "string", "boolean"].includes(typeof v);
const operators = {
  "+": (a, b) => a + b,
  "-": (a, b) => a - b,
  "*": (a, b) => a * b,
  "/": (a, b) => a / b,
  "%": (a, b) => a % b,
  "===": (a, b) => a === b,
  "!==": (a, b) => a !== b,
  "<": (a, b) => a < b,
  ">": (a, b) => a > b,
  "<=": (a, b) => a <= b,
  ">=": (a, b) => a >= b,
};
export function expressionGraph(programs, entries) {
  const files = new Set(programs.keys()),
    owners = new WeakMap();
  for (const [file, p] of programs) owners.set(p.node, file);
  const fileOf = (p) => owners.get(p.scope.getProgramParent().path.node);
  function imported(binding) {
    let path = binding.path,
      decl = path.parent,
      name = key(path.node.imported) ?? "default";
    const seen = new Set();
    while (decl?.source?.value?.startsWith(".") && seen.size < 12) {
      const candidates = resolveImport(fileOf(path), decl.source.value, files);
      if (candidates.length !== 1 || seen.has(candidates[0])) return;
      const file = candidates[0],
        program = programs.get(file);
      seen.add(file);
      let next;
      for (const exp of program.get("body")) {
        if (exp.isExportDefaultDeclaration() && name === "default")
          return exp.get("declaration");
        if (!exp.isExportNamedDeclaration() || exp.node.exportKind === "type")
          continue;
        if (
          exp.node.declaration &&
          Object.hasOwn(exp.get("declaration").getBindingIdentifiers(), name)
        )
          return program.scope.getBinding(name)?.path;
        const spec = exp
          .get("specifiers")
          .find((s) => key(s.node.exported) === name);
        if (!spec) continue;
        name = key(spec.node.local);
        if (!exp.node.source) return program.scope.getBinding(name)?.path;
        next = spec;
        break;
      }
      if (!next) return;
      path = next;
      decl = path.parent;
    }
  }
  const calls = new Map();
  for (const { p, row } of entries.values()) {
    if (row.kind !== "component" || !p) continue;
    const binding = p.scope.getBinding(row.name);
    const fn = binding?.kind === "module" ? imported(binding) : binding?.path;
    if (!fn) continue;
    const node = fn.isVariableDeclarator() ? fn.node.init : fn.node;
    if (!calls.has(node)) calls.set(node, []);
    calls.get(node).push({ p, row });
  }
  function trace(start) {
    const steps = [],
      active = new Set(),
      gaps = new Set(),
      arms = [];
    let count = 0;
    function gap(reason) {
      gaps.add(reason);
      return unknown;
    }
    function visit(p, env = new Map()) {
      if (!p?.node) return gap("MISSING");
      if (++count > 192 || active.size > 24) return gap("LIMIT");
      if (active.has(p.node)) return gap("CYCLE");
      const n = p.node;
      if (steps.length < 48)
        steps.push({
          file: fileOf(p),
          line: n.loc.start.line,
          kind: n.type,
          ...(p.isIdentifier() ? { name: n.name } : {}),
        });
      active.add(n);
      try {
        const read = (x) => visit(x, env),
          get = (k) => read(p.get(k));
        if (p.isStringLiteral() || p.isNumericLiteral() || p.isBooleanLiteral())
          return n.value;
        if (p.isNullLiteral()) return null;
        if (
          p.isTSAsExpression() ||
          p.isTSNonNullExpression() ||
          p.isTSSatisfiesExpression() ||
          p.isJSXExpressionContainer()
        )
          return get("expression");
        if (p.isIdentifier()) {
          const b = p.scope.getBinding(n.name);
          if (!b) return gap("EXTERNAL");
          if (env.has(b)) return env.get(b);
          if (b.constantViolations.length) return gap("MUTABLE");
          if (b.kind === "module") {
            const def = imported(b);
            return def ? read(def) : gap("IMPORT");
          }
          if (b.kind === "param") {
            const fn = b.path.getFunctionParent();
            const list = calls.get(fn?.node) ?? [];
            if (!list.length || list.length > 16)
              return gap("PROP_OR_CALLBACK");
            const pattern = fn.node.params[0];
            const prop = pattern?.properties?.find(
              (a) => (a.value?.name ?? a.value?.left?.name) === n.name,
            );
            const k = key(prop?.key);
            const values = list.map(({ p: site, row }) => {
              if (row.spread || row.many) return gap("AMBIGUOUS_CALL");
              if (pattern?.name === n.name) return read(site);
              if (!k) return gap("PARAMETER");
              const attr = site
                .get("attributes")
                .find((a) => key(a.node.name) === k);
              if (attr) return attr.node.value ? read(attr.get("value")) : true;
              const fallback = fn
                .get("params.0.properties")
                .find((a) => a.node === prop);
              return fallback.node.value.type === "AssignmentPattern"
                ? read(fallback.get("value.right"))
                : gap("MISSING_PROP");
            });
            if (values.every((v) => Object.is(v, values[0]))) return values[0];
            arms.push(...values.filter(scalar));
            return gap("MULTIPLE_CALLERS");
          }
          if (
            b.path.isVariableDeclarator() &&
            !b.path.get("id").isIdentifier()
          ) {
            const source = read(b.path.get("init")),
              pattern = b.path.node.id;
            const k =
              pattern.type === "ArrayPattern"
                ? pattern.elements.findIndex((a) => a?.name === n.name)
                : key(
                    pattern.properties?.find((a) => a.value?.name === n.name)
                      ?.key,
                  );
            return source !== unknown &&
              source != null &&
              Object.hasOwn(source, k)
              ? source[k]
              : gap("DESTRUCTURE");
          }
          return read(b.path);
        }
        if (p.isVariableDeclarator()) return get("init");
        if (p.isConditionalExpression()) {
          const test = get("test");
          if (test !== unknown) return get(test ? "consequent" : "alternate");
          const a = get("consequent"),
            b = get("alternate");
          arms.push(...[a, b].filter(scalar));
          return Object.is(a, b) ? a : gap("BRANCH");
        }
        if (p.isLogicalExpression()) {
          const a = get("left");
          if (a === unknown) {
            const b = get("right");
            if (scalar(b)) arms.push(b);
            return unknown;
          }
          return (
            n.operator === "&&" ? a : n.operator === "||" ? !a : a == null
          )
            ? get("right")
            : a;
        }
        if (p.isBinaryExpression()) {
          const a = get("left"),
            b = get("right");
          if (!scalar(a) || !scalar(b) || !Object.hasOwn(operators, n.operator))
            return gap("OPERATOR");
          const v = operators[n.operator](a, b);
          return (
            typeof v === "string"
              ? v.length <= 2048
              : typeof v === "boolean" || Number.isFinite(v)
          )
            ? v
            : gap("RANGE");
        }
        if (p.isUnaryExpression()) {
          const v = get("argument");
          if (!scalar(v)) return unknown;
          return n.operator === "!"
            ? !v
            : n.operator === "-"
              ? -v
              : gap("UNARY");
        }
        if (p.isTemplateLiteral()) {
          let s = n.quasis[0].value.cooked;
          const args = p.get("expressions").map(read);
          for (const [i, v] of args.entries()) {
            if (!scalar(v) || s.length > 2048) return gap("TEMPLATE");
            s += v + n.quasis[i + 1].value.cooked;
          }
          return s;
        }
        if (p.isArrayExpression()) return p.get("elements").map(read);
        if (p.isObjectExpression() || p.isJSXOpeningElement()) {
          const o = Object.create(null);
          for (const a of p.get(
            p.isObjectExpression() ? "properties" : "attributes",
          )) {
            if (a.isSpreadElement() || a.isJSXSpreadAttribute()) {
              const v = read(a.get("argument"));
              if (!v || v === unknown || Object.getPrototypeOf(v) !== null)
                return gap("SPREAD");
              Object.assign(o, v);
              continue;
            }
            if (!a.isObjectProperty() && !a.isJSXAttribute())
              return gap("ACCESSOR");
            const k = a.node.computed
              ? read(a.get("key"))
              : key(a.node.key ?? a.node.name);
            if (!safe(k)) return gap("KEY");
            o[k] = a.node.value ? read(a.get("value")) : true;
          }
          return o;
        }
        if (p.isMemberExpression() || p.isOptionalMemberExpression()) {
          const o = get("object"),
            k = n.computed ? get("property") : key(n.property);
          if (
            o == null ||
            o === unknown ||
            (!safe(k) && !Number.isInteger(k)) ||
            !Object.hasOwn(o, k)
          )
            return gap("MEMBER");
          return o[k];
        }
        if (p.isCallExpression() || p.isOptionalCallExpression()) {
          const args = p.get("arguments").map(read);
          const binding = n.callee.name && p.scope.getBinding(n.callee.name);
          let fn =
            binding?.kind === "module" ? imported(binding) : binding?.path;
          if (fn?.isVariableDeclarator()) fn = fn.get("init");
          if (
            !fn?.isFunction() ||
            fn.node.async ||
            fn.node.generator ||
            binding.constantViolations.length
          ) {
            read(p.get("callee"));
            return gap("RUNTIME_CALL");
          }
          const next = new Map(env);
          for (const [i, param] of fn.get("params").entries()) {
            if (!param.isIdentifier()) return gap("PARAMETER");
            next.set(fn.scope.getBinding(param.node.name), args[i] ?? unknown);
          }
          const body = fn.get("body");
          if (!body.isBlockStatement()) return visit(body, next);
          const stmts = body.get("body");
          if (stmts.length === 1 && stmts[0].isReturnStatement())
            return visit(stmts[0].get("argument"), next);
          return gap("FUNCTION_BODY");
        }
        return gap(n.type);
      } finally {
        active.delete(n);
      }
    }
    const v = visit(start);
    const known =
      v !== unknown && !gaps.size && scalar(v) && String(v).length <= 250;
    return {
      state: known ? "inferred" : "runtime",
      ...(known ? { value: v } : {}),
      steps,
      reasons: [...gaps],
      alternatives: [
        ...new Set(arms.filter((a) => String(a).length < 160)),
      ].slice(0, 16),
    };
  }
  return trace;
}

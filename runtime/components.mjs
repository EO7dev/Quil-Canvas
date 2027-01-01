import {readGlobals,allowed,planExtraction} from "./globals.mjs";
import { expressionGraph } from "./expression-trace.mjs";
import { writable,rootKey } from "./recovery.mjs";
import { marker } from "../dist/sites.mjs";
import { randomUUID } from "node:crypto";
import { readFileSync, statSync, realpathSync } from "node:fs";
import { join, sep } from "node:path";
import { parse } from "@babel/parser";
import traverse from "@babel/traverse";
import postcss from "postcss";
import { hash } from "../src/engine/project/disk.ts";
import { resolveImport } from "../src/engine/project/analysis.ts";
import { current } from "./recovery.mjs";
import { applySpans, difference } from "./transform.mjs";
import { motionKernel } from "./studio-motion.mjs";
const walk = traverse.default ?? traverse,
  K = motionKernel();
const fail = (reason = "UNSUPPORTED") => {
  throw Object.assign(Error(reason), { reason });
};
const own = (o, k) => Object.hasOwn(o, k);
const key = (n) => n?.name ?? n?.value;
const blocked = (k) => ["__proto__", "constructor", "prototype"].includes(k);
const motionSource = (s) => ["motion/react", "framer-motion"].includes(s);
const jsx = (text) =>
  parse(text, {
    sourceType: "unambiguous",
    plugins: ["typescript", "jsx", "decorators-legacy"],
  });
function literal(node, depth = 0) {
  if (!node || depth > 10) return undefined;
  const read = (n) => literal(n, depth + 1);
  switch (node.type) {
    case "TSAsExpression":
    case "TSSatisfiesExpression":
    case "JSXExpressionContainer":
      return read(node.expression);
    case "StringLiteral":
    case "NumericLiteral":
    case "BooleanLiteral":
      return node.value;
    case "UnaryExpression":
      if (node.operator === "-" && node.argument.type === "NumericLiteral")
        return -node.argument.value;
      break;
    case "ArrayExpression": {
      const arr = node.elements.map(read);
      if (!arr.includes(undefined)) return arr;
      break;
    }
    case "ObjectExpression": {
      const result = Object.create(null);
      for (const p of node.properties) {
        const k = key(p.key);
        if (
          p.type !== "ObjectProperty" ||
          p.computed ||
          blocked(k) ||
          own(result, k)
        )
          return;
        const v = read(p.value);
        if (v === undefined) return;
        result[k] = v;
      }
      return result;
    }
  }
}
function imported(path, name) {
  if (typeof name !== "string") return;
  const b = path.scope.getBinding(name),
    n = b?.path.node,
    decl = b?.path.parent;
  if (
    !b ||
    b.constantViolations.length ||
    decl?.type !== "ImportDeclaration" ||
    decl.importKind === "type" ||
    n.importKind === "type"
  )
    return;
  return {
    source: decl.source.value,
    symbol:
      key(n.imported) ??
      (n.type === "ImportNamespaceSpecifier" ? "*" : "default"),
    decl,
    b,
    n,
  };
}
function inventory(root) {
  try {
    const dir = realpathSync(join(root, "node_modules/lucide-react"));
    for (const name of [
      "dist/esm/lucide-react.mjs",
      "dist/esm/lucide-react.js",
    ]) {
      const f = join(dir, name);
      let path;
      try {
        path = realpathSync(f);
      } catch {
        continue;
      }
      if (
        !path.startsWith(dir + sep) ||
        !statSync(path).isFile() ||
        statSync(path).size > 2000000
      )
        continue;
      const text = readFileSync(path, "utf8"),
        icons = new Set();
      for (const m of text.matchAll(
        /export\s*\{([^}]+)\}\s*from\s*['"]\.\/icons\/[\w-]+\.m?js['"]/g,
      ))
        for (const a of m[1].matchAll(/default as ([A-Z]\w*)/g))
          icons.add(a[1]);
      return [...icons].sort();
    }
  } catch {}
  return [];
}
const refs = (text) => [
  ...new Set([...text.matchAll(/var\(\s*(--[\w-]+)/g)].map((m) => m[1])),
];
export function componentIndex(files, icons = []) {
  const paths = new Set(files.keys()),
    entries = new Map(),
    issues = [],
    units = [],
    tokenUses = new Map();
  const add = (file, node, kind, data, privateData = {}) => {
    const id = hash(
      JSON.stringify([
        file,
        kind,
        node.start ?? node.source.start.offset,
        hashes.get(file),
      ]),
    );
    const row = {
      id,
      file,
      kind,
      line: node.loc?.start.line ?? node.source?.start.line,
      ...data,
    };
    entries.set(id, { row, node, ...privateData });
    return row;
  };
  const hashes = new Map([...files].map(([f, t]) => [f, hash(t)]));
  for (const [file, text] of files) {
    for (const ref of refs(text)) {
      if (!tokenUses.has(ref)) tokenUses.set(ref, new Set());
      tokenUses.get(ref).add(file);
    }
    try {
      if (file.endsWith(".css")) {
        postcss.parse(text, { from: undefined }).walkDecls((d) => {
          if (!d.prop.startsWith("--")) return;
          const conditions = [];
          for (let p = d.parent; p && p.type !== "root"; p = p.parent)
            conditions.push(p.selector ?? "@" + p.name + " " + p.params);
          add(file, d, "token", {
            name: d.prop,
            value: d.value,
            conditions,
            important: d.important === true,
            refs: refs(d.value),
          });
        });
      } else units.push({ file, text, ast: jsx(text) });
    } catch {
      issues.push({ file, reason: "PARSE_ERROR" });
    }
  }
  const programs = new Map();
  for (const { file, text, ast } of units) {
    const client = ast.program.directives.some(
      (x) => x.value.value === "use client",
    );
    walk(ast, {
      Program(p) {
        programs.set(file, p);
      },
      CallExpression(p) {
        const n = p.node,
          b = imported(p, n.callee.name);
        if (!b) return;
        const { symbol, source } = b;
        const parent =
          p.parent.type === "VariableDeclarator" ? p.parent.id : null;
        const name = parent ? text.slice(parent.start, parent.end) : null;
        if (symbol === "cva" && source === "class-variance-authority") {
          const options = literal(n.arguments[1]);
          add(
            file,
            n,
            "cva",
            {
              name,
              base: literal(n.arguments[0]),
              variants: options?.variants,
              defaults: options?.defaultVariants,
              compounds: options?.compoundVariants,
              dynamic: !options?.variants,
            },
            { p },
          );
        } else if (
          motionSource(source) &&
          /^(useMotionValue|useScroll|useTransform|useSpring|useAnimationControls|useAnimate|animate|stagger|useInView|useVelocity|useReducedMotion)$/.test(
            symbol,
          )
        ) {
          const args = n.arguments.map(
            (a) =>
              literal(a) ?? {
                expression: text.slice(a.start, a.end).slice(0, 120),
              },
          );
          add(
            file,
            n,
            "driver",
            { name, symbol, args, driver: "observe" },
            { p },
          );
        } else if (["cn", "clsx", "twMerge"].includes(symbol))
          add(file, n, "classes", {
            symbol,
            source,
            inputs: n.arguments.map((a) =>
              text.slice(a.start, a.end).slice(0, 160),
            ),
          });
      },
      JSXOpeningElement(p) {
        const n = p.node,
          name = text.slice(n.name.start, n.name.end),
          [base, part] = name.split("."),
          b = imported(p, base);
        const { source, symbol } = b ?? {};
        const motion =
          motionSource(source) && ["motion", "m"].includes(symbol) && part;
        const icon =
          source === "lucide-react" && (symbol === "*" ? part : symbol);
        const primitive = /^(@radix-ui\/|radix-ui$|@base-ui\/)/.test(source);
        const local = source?.startsWith(".")
          ? resolveImport(file, source, paths)
          : [];
        const owner =
          local.length === 1
            ? local[0]
            : !source && p.scope.hasBinding(base)
              ? file
              : undefined;
        const kind = icon
          ? "icon"
          : motion
            ? "motion"
            : primitive
              ? "primitive"
              : motionSource(source)
                ? "boundary"
                : /^[a-z]/.test(base)
                  ? "element"
                  : "component";
        const props = Object.create(null),
          attrs = new Map(),
          dynamic = [];
        let spread = false;
        for (const a of n.attributes) {
          if (a.type === "JSXSpreadAttribute") {
            spread = true;
            continue;
          }
          const k = key(a.name);
          if (typeof k !== "string" || attrs.has(k) || blocked(k)) {
            spread = true;
            continue;
          }
          attrs.set(k, a);
          let v = a.value ? literal(a.value) : true;
          if (v === undefined) {
            dynamic.push(k);
            v = {
              expression: text.slice(a.value.start, a.value.end).slice(0, 160),
            };
          }
          props[k] = v;
        }
        const many = !!p.findParent(
          (a) =>
            a.isLoop() ||
            (a.isFunction() && a.parentPath.isCallExpression()) ||
            a.isConditionalExpression() ||
            a.isLogicalExpression(),
        );
        const parent = p.findParent(
          (a) => a.isJSXElement() && a.node !== p.parent,
        );
        const data = {
          name,
          source,
          symbol,
          owner,
          client,
          props,
          spread,
          dynamic,
          many,
          parentLine: parent?.node.loc.start.line,
          ...(icon ? { icon, available: icons.includes(icon) } : {}),
          ...(motion
            ? {
                triggers: K.gestures.filter((k) => attrs.has(k)),
                driver: "observe",
              }
            : {}),
          ...(primitive
            ? {
                part: part ?? symbol,
                portal: /Portal/.test(name + " " + symbol),
                controlled: ["open", "checked", "value"].some((k) =>
                  attrs.has(k),
                ),
              }
            : {}),
        };
        const row = add(file, n, kind, data, { p, b, attrs, ast });
        const v = attrs.get("variants")?.value?.expression;
        if (v?.type === "Identifier") {
          const binding = p.scope.getBinding(v.name);
          if (binding?.constant && binding.path.isVariableDeclarator()) {
            const def = binding.path.node.init;
            if (def?.type === "ObjectExpression") {
              row.definition = add(file, def, "variants", {
                name: v.name,
                values: literal(def),
                references: binding.references,
              }).id;
            }
          }
        }
      },
    });
  }
  const modules = new Map(units.map((u) => [u.file, u.ast.program.body]));
  function trace(file, name, seen = new Set()) {
    if (seen.has(file) || seen.size > 12) return;
    seen.add(file);
    const links = modules
      .get(file)
      ?.filter(
        (d) =>
          d.type === "ExportNamedDeclaration" &&
          d.source &&
          d.exportKind !== "type",
      )
      .flatMap((d) =>
        d.specifiers
          .filter(
            (a) =>
              a.type === "ExportSpecifier" &&
              a.exportKind !== "type" &&
              key(a.exported) === name,
          )
          .map((a) => ({ name: key(a.local), source: d.source.value })),
      );
    if (!links?.length) return { file, name };
    if (links.length !== 1) return;
    const link = links[0];
    if (link.source === "lucide-react") return { icon: link.name };
    if (!link.source.startsWith(".")) return;
    const files = resolveImport(file, link.source, paths);
    return files.length === 1 ? trace(files[0], link.name, seen) : undefined;
  }
  for (const { row } of entries.values()) {
    if (row.kind !== "component" || !row.owner || !row.symbol) continue;
    const origin = trace(row.owner, row.symbol);
    if (origin?.icon) {
      Object.assign(row, {
        kind: "icon",
        icon: origin.icon,
        barrel: true,
        available: icons.includes(origin.icon),
      });
    } else if (origin) {
      row.owner = origin.file;
      row.resolvedName = origin.name;
    } else row.owner = undefined;
  }
  const rows = [...entries.values()].map((e) => e.row);
  const hooks = new Map();
  for (const { row, p } of entries.values())
    if (row.kind === "driver" && p.parent.type === "VariableDeclarator")
      hooks.set(p.parent, row.id);
  for (const { row, p } of entries.values()) {
    if (row.kind !== "driver" && row.kind !== "motion") continue;
    const input = new Set();
    const record = (ref) => {
      const id = hooks.get(ref.scope.getBinding(ref.node.name)?.path.node);
      if (id && id !== row.id) input.add(id);
    };
    p.traverse({ ReferencedIdentifier: record });
    row.dependencies = [...input];
  }
  const axes = rows.filter((r) => r.kind === "cva");
  for (const row of rows) {
    if (row.kind === "token")
      row.consumers = [...(tokenUses.get(row.name) ?? [])];
    if (row.kind === "component" && row.owner) {
      const choices = axes.filter((x) => x.file === row.owner);
      if (choices.length === 1) {
        const axis = choices[0];
        row.candidate = axis.id;
        const spec = entries.get(axis.id),
          binding = spec.p.scope.getBinding(axis.name ?? "");
        if (
          binding?.constant &&
          binding.path.node === spec.p.parent &&
          axis.variants
        ) {
          for (const ref of binding.referencePaths) {
            const fn = ref.getFunctionParent(),
              call = ref.parent;
            if (
              !fn ||
              call.type !== "CallExpression" ||
              call.callee !== ref.node ||
              call.arguments[0]?.type !== "ObjectExpression"
            )
              continue;
            const id = fn.node.id?.name ?? fn.parent.id?.name;
            const target = row.source
              ? (row.resolvedName ?? row.symbol)
              : row.name;
            if (
              !id ||
              target !== id ||
              !fn.scope.getBinding(id)?.scope.path.isProgram()
            )
              continue;
            const fields = fn.node.params[0];
            if (fields?.type !== "ObjectPattern") continue;
            row.proven = Object.keys(axis.variants).filter(
              (k) =>
                fields.properties.some(
                  (a) =>
                    !a.computed &&
                    key(a.key) === k &&
                    (a.value?.name ?? a.value?.left?.name) === k,
                ) &&
                call.arguments[0].properties.every(
                  (a) => a.type === "ObjectProperty" && !a.computed,
                ) &&
                call.arguments[0].properties.some(
                  (a) => key(a.key) === k && a.value.name === k,
                ),
            );
          }
        }
      }
    }
  }
  const tokens = rows.filter((x) => x.kind === "token");
  const reverse = new Map();
  for (const token of tokens)
    for (const ref of token.refs) {
      if (!reverse.has(ref)) reverse.set(ref, new Set());
      reverse.get(ref).add(token.name);
    }
  for (const token of tokens) {
    const queue = new Set([token.name]),
      consumers = new Set();
    for (const name of queue) {
      if (queue.size > 512) fail("PROJECT_LIMIT");
      for (const next of reverse.get(name) ?? []) queue.add(next);
      for (const file of tokenUses.get(name) ?? []) consumers.add(file);
    }
    token.consumers = [...consumers];
    token.dependents = [...queue].slice(1);
  }
  for (const r of rows) {
    if (!r.candidate) continue;
    const a = entries.get(r.candidate).row;
    if (
      !a.variants ||
      r.spread ||
      Object.keys(a.variants).some((k) => r.dynamic.includes(k))
    )
      continue;
    const choices = {
      ...a.defaults,
      ...Object.fromEntries(
        Object.entries(r.props).filter(([k]) => own(a.variants, k)),
      ),
    };
    const classes = [
      a.base,
      ...Object.entries(a.variants).map(
        ([k, options]) => options?.[choices[k]],
      ),
    ];
    for (const c of Array.isArray(a.compounds) ? a.compounds : []) {
      if (
        Object.entries(c).every(
          ([k, v]) =>
            ["class", "className"].includes(k) ||
            [v].flat().includes(choices[k]),
        )
      )
        classes.push(c.class, c.className);
    }
    r.composition = {
      choices,
      classes: classes.filter(Boolean),
      override: r.props.className,
      certainty: "candidate",
    };
  }
  const traceValue = expressionGraph(programs, entries);
  for (const { p, row } of entries.values()) {
    if (!row.props || (!row.spread && !row.dynamic.length)) continue;
    const traces = Object.create(null);
    for (const a of p.get("attributes")) {
      if (a.isJSXSpreadAttribute()) {
        (traces.spreads ??= []).push(traceValue(a.get("argument")));
        continue;
      }
      const name = key(a.node.name);
      if (
        row.dynamic.includes(name) &&
        Object.hasOwn(describeSource(row).props, name)
      )
        traces[name] = traceValue(a.get("value"));
    }
    row.traces = traces;
  }
  return { rows, entries, issues, icons, files, hashes };
}
function safeColor(v) {
  return (
    typeof v === "string" &&
    /^(?:#[\da-f]{3,4}|#[\da-f]{6}|#[\da-f]{8}|[a-z]{1,25}|(?:rgb|rgba|hsl|hsla|oklch)\([\d.,% /-]+\)|var\(--[a-z0-9_-]+\))$/i.test(
      v,
    )
  );
}
function validIcon(k, v) {
  if (["color", "stroke", "fill"].includes(k)) return safeColor(v);
  if (["width", "height", "size", "strokeWidth"].includes(k))
    return (
      typeof v === "number" && v >= 0 && v <= (k === "strokeWidth" ? 24 : 2048)
    );
  if (k === "absoluteStrokeWidth" || k === "aria-hidden")
    return typeof v === "boolean";
  if (k === "aria-label")
    return typeof v === "string" && v.trim() && v.length <= 150;
  if (k === "transform")
    return (
      typeof v === "string" &&
      /^(?:(?:rotate|translate|scale|skewX|skewY)\([-\d., ]+\) *){1,5}$/.test(v)
    );
  return false;
}
function validClasses(v) {
  return typeof v === "string" && v.length < 512 && /^[\w:/ .!%-]+$/.test(v);
}
function validateMotion(k, v, props) {
  if (K.gestures.includes(k)) {
    if (typeof v === "string" && own(props.variants ?? {}, v)) return;
    if (k === "initial" && v === false) return;
    K.target(v);
    for (const a of Object.values(v))
      if (Array.isArray(a))
        K.transition(v.transition ?? props.transition, a.length);
  } else if (k === "transition") {
    K.transition(v);
    for (const trigger of K.gestures)
      for (const a of Object.values(props[trigger] ?? {}))
        if (Array.isArray(a)) K.transition(v, a.length);
  } else if (
    k === "variants" &&
    v &&
    typeof v === "object" &&
    !Array.isArray(v)
  ) {
    for (const [label, t] of Object.entries(v)) {
      if (blocked(label) || !/^\w[\w-]*$/.test(label)) fail();
      K.target(t);
    }
  } else if (
    k === "layout" &&
    [true, false, "size", "position", "preserve-aspect"].includes(v)
  )
    return;
  else if (
    k === "layoutId" &&
    typeof v === "string" &&
    /^[\w-]{1,100}$/.test(v)
  )
    return;
  else if (k === "drag" && [true, false, "x", "y"].includes(v)) return;
  else if (
    [
      "dragMomentum",
      "dragDirectionLock",
      "layoutScroll",
      "layoutRoot",
    ].includes(k) &&
    typeof v === "boolean"
  )
    return;
  else if (k === "dragElastic" && typeof v === "number" && v >= 0 && v <= 1)
    return;
  else if (
    k === "viewport" &&
    v &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    Object.keys(v).every((x) =>
      x === "once"
        ? typeof v[x] === "boolean"
        : x === "amount" &&
          (["some", "all"].includes(v[x]) ||
            (typeof v[x] === "number" && v[x] >= 0 && v[x] <= 1)),
    )
  )
    return;
  else fail();
}
// Preserve the exact source around a changed leaf. Never print a reconstructed module.
export function componentPatch(index, input) {
  const e = index.entries.get(input.id);
  if (!e) fail("STALE_TARGET");
  const { row: r, node: n, p, b, attrs } = e,
    { file, kind } = r;
  const text = index.files.get(file),
    spans = [];
  const replace = ({ start, end }, replacement) =>
    spans.push({ start, end, expected: text.slice(start, end), replacement });
  const insert = (start, v) => replace({ start, end: start }, v);
  const json = (v) => JSON.stringify(v).replaceAll("<", "\\u003c");
  const { action, key: k, value: v, scope } = input;
  if (
    index.issues.length ||
    r.spread ||
    r.many ||
    Object.keys(input).some(
      (x) => !["action", "key", "value", "scope", "id", "path"].includes(x),
    )
  )
    fail();
  if (
    scope !==
    ({
      token: "token",
      variants: "definition",
      cva: "variant",
      driver: "definition",
    }[kind] ?? "site")
  )
    fail("INVALID_SCOPE");
  let addition = "";
  function prop(name, value) {
    if (
      !/^[a-zA-Z][\w-]*$/.test(name) ||
      blocked(name) ||
      r.dynamic.includes(name)
    )
      fail();
    const attr = attrs.get(name);
    if (attr) {
      if (attr.value) {
        if (
          attr.value.innerComments?.length ||
          /\/\*/.test(text.slice(attr.value.start, attr.value.end))
        )
          fail();
        replace(attr.value, "{" + json(value) + "}");
      } else insert(attr.end, "={" + json(value) + "}");
    } else addition += " " + name + "={" + json(value) + "}";
  }
  function leaf(node, path, value) {
    if (!Array.isArray(path) || !path.length || path.length > 8) fail();
    for (const step of path) {
      if (typeof step !== "string" || blocked(step)) fail();
      node = node?.properties?.find(
        (a) => key(a.key) === step && !a.computed && !a.shorthand,
      )?.value;
    }
    if (
      !node ||
      literal(node) === undefined ||
      text.slice(node.start, node.end).includes("/*")
    )
      fail();
    replace(node, json(value));
  }
  if (
    (kind === "motion" && r.name.split(".").length !== 2) ||
    (kind === "icon" && r.name.includes(".") && b?.symbol !== "*")
  )
    fail();
  if (kind === "token" && action === "set") {
    if (
      !safeColor(v) &&
      !(
        typeof v === "string" &&
        /^-?\d+(?:\.\d+)?(?:rem|em|px|%|ms|s|deg)?$/.test(v)
      )
    )
      fail();
    if (v.startsWith("var(")) fail();
    const start = n.source.start.offset + n.prop.length + n.raws.between.length;
    if (text.slice(start, start + n.value.length) !== n.value || n.raws.value)
      fail();
    replace({ start, end: start + n.value.length }, v);
  } else if (kind === "icon" && action === "swap") {
    if (r.barrel || !r.available || !index.icons.includes(v) || v === r.icon)
      fail();
    let local = v;
    if (b.symbol === "*") local = b.n.local.name + "." + v;
    else {
      const existing = b.decl.specifiers.find(
        (a) =>
          a.imported?.name === v &&
          a.importKind !== "type" &&
          imported(p, a.local.name)?.n === a,
      );
      if (existing) local = existing.local.name;
      else {
        let i = 0;
        while (
          p.scope.hasBinding(local) ||
          p.scope.hasGlobal(local) ||
          e.ast.program.body.some(
            (d) =>
              d.type === "ExportNamedDeclaration" &&
              d.declaration?.id?.name === local,
          )
        )
          local = "Quil" + v + ++i;
        const spec = v + (v === local ? "" : " as " + local);
        if (
          b.b.references === 1 &&
          b.n.type === "ImportSpecifier" &&
          !text.slice(b.n.start, b.n.end).includes("/*")
        )
          replace(b.n, spec);
        else
          insert(b.decl.end, "\nimport { " + spec + ' } from "lucide-react";');
      }
    }
    replace(n.name, local);
    if (p.parent.closingElement) replace(p.parent.closingElement.name, local);
  } else if (
    kind === "icon" &&
    r.available &&
    action === "set" &&
    validIcon(k, v)
  ) {
    if (
      (k === "aria-hidden" && v && own(r.props, "aria-label")) ||
      (k === "aria-label" && r.props["aria-hidden"])
    )
      fail();
    prop(k, v);
  } else if (
    ["element", "icon", "motion"].includes(kind) &&
    action === "class" &&
    validClasses(v) &&
    typeof k === "string" &&
    typeof r.props.className === "string" &&
    k &&
    !/\s/.test(k)
  ) {
    const parts = r.props.className.split(/(\s+)/);
    if (parts.filter((x) => x === k).length !== 1) fail();
    parts[parts.indexOf(k)] = v;
    prop("className", parts.join(""));
  } else if (kind === "component" && action === "choice") {
    const axis = index.entries.get(r.candidate)?.row;
    if (
      !r.proven?.includes(k) ||
      !axis?.variants ||
      !own(axis.variants, k) ||
      typeof v !== "string" ||
      !own(axis.variants[k], v)
    )
      fail();
    prop(k, v);
  } else if (kind === "cva" && action === "classes" && validClasses(v)) {
    if (
      !r.variants ||
      input.path?.length !== 2 ||
      !input.path.every((x) => typeof x === "string") ||
      typeof r.variants[input.path[0]]?.[input.path[1]] !== "string"
    )
      fail();
    leaf(n.arguments[1], ["variants", ...input.path], v);
  } else if (
    kind === "variants" &&
    action === "channel" &&
    r.values &&
    input.path?.length === 2
  ) {
    K.target({ [input.path[1]]: v });
    leaf(n, input.path, v);
  } else if (
    kind === "driver" &&
    action === "range" &&
    r.symbol === "useTransform"
  ) {
    if (
      !Array.isArray(v) ||
      v.length !== 2 ||
      !n.arguments[0] ||
      n.arguments.length < 3
    )
      fail();
    K.map(0, ...v);
    for (let i = 0; i < 2; i++) {
      const arg = n.arguments[i + 1];
      if (!Array.isArray(literal(arg))) fail();
      replace(arg, json(v[i]));
    }
  } else if (kind === "motion" && action === "channel") {
    if (
      r.dynamic.includes(k) ||
      !K.gestures.includes(k) ||
      input.path?.length !== 1
    )
      fail();
    validateMotion(k, { ...r.props[k], [input.path[0]]: v }, r.props);
    leaf(attrs.get(k)?.value?.expression, input.path, v);
  } else if (kind === "motion" && ["add", "remove"].includes(action)) {
    const path = input.path,
      object = attrs.get(k)?.value?.expression;
    if (
      !K.gestures.includes(k) ||
      !Array.isArray(path) ||
      path.length !== 1 ||
      !K.props.includes(path[0]) ||
      object?.type !== "ObjectExpression" ||
      r.dynamic.includes(k)
    )
      fail();
    const channel = path[0],
      target = { ...r.props[k] };
    const pos = object.properties.findIndex((a) => key(a.key) === channel);
    if (action === "add") {
      if (pos !== -1) fail();
      target[channel] = v;
      insert(
        object.start + 1,
        json(channel) + ":" + json(v) + (object.properties.length ? ", " : ""),
      );
    } else {
      if (pos === -1 || object.properties.length === 1) fail();
      delete target[channel];
      const before = object.properties[pos - 1],
        current = object.properties[pos],
        after = object.properties[pos + 1];
      const range = {
        start: after ? current.start : before.end,
        end: after ? after.start : current.end,
      };
      if (/\/\*|\/\//.test(text.slice(range.start, range.end))) fail();
      replace(range, "");
    }
    validateMotion(k, target, r.props);
  } else if (
    kind === "driver" &&
    action === "set" &&
    ["useMotionValue", "useSpring"].includes(r.symbol)
  ) {
    const arg = n.arguments[r.symbol === "useSpring" ? 1 : 0];
    if (
      !arg ||
      literal(arg) === undefined ||
      /\/\*|\/\//.test(text.slice(arg.start, arg.end))
    )
      fail();
    if (r.symbol === "useSpring") K.transition(v);
    else if (typeof literal(arg) !== "number" || !Number.isFinite(v)) fail();
    replace(arg, json(v));
  } else if (kind === "motion" && action === "set") {
    validateMotion(k, v, r.props);
    prop(k, v);
  } else if (
    kind === "boundary" &&
    b.symbol === "AnimatePresence" &&
    action === "set" &&
    ((k === "mode" && ["sync", "wait", "popLayout"].includes(v)) ||
      (["initial", "propagate"].includes(k) && typeof v === "boolean"))
  ) {
    prop(k, v);
  } else if (
    ["element", "motion"].includes(kind) &&
    action === "recipe" &&
    own(K.recipes, v)
  ) {
    if (kind === "element") {
      if (
        !r.client ||
        attrs.has("ref") ||
        [...attrs.keys()].some((x) => /^on[A-Z]/.test(x)) ||
        !["div", "span", "button", "section", "article", "li"].includes(r.name)
      )
        fail();
      const binding = Object.keys(p.scope.getAllBindings()).find((name) => {
        const imp = imported(p, name);
        return imp?.symbol === "motion" && motionSource(imp.source);
      });
      if (!binding) fail();
      insert(n.name.start, binding + ".");
      if (p.parent.closingElement)
        insert(p.parent.closingElement.name.start, binding + ".");
    }
    const recipe = K.recipes[v],
      values = Array.isArray(recipe)
        ? {
            initial: recipe[0],
            animate: recipe[1],
            ...(recipe[2] ? { transition: recipe[2] } : {}),
          }
        : recipe;
    for (const [name, val] of Object.entries(values)) {
      if (attrs.has(name)) fail();
      prop(name, val);
    }
  } else fail();
  if (addition) insert(n.name.end, addition);
  const after = applySpans(text, spans);
  if (after === text) fail("NO_CHANGE");
  difference(text, after);
  if (kind === "token") postcss.parse(after);
  else jsx(after);
  return { file, after, spans };
}
// Only component-facing fields cross the local inspection boundary.
function describeSource(row) {
  if (!row.props) return row;
  const names = new Set([
    ...K.gestures,
    ...(row.proven ?? []),
    ..."size width height color fill stroke strokeWidth absoluteStrokeWidth transform className variant asChild data-state data-slot aria-hidden aria-label transition variants layout layoutId layoutRoot layoutScroll mode propagate drag dragMomentum dragElastic dragDirectionLock viewport".split(
      " ",
    ),
  ]);
  const props = Object.fromEntries(
    Object.entries(row.props)
      .filter(([k]) => names.has(k))
      .map(([k, v]) => [k, row.dynamic.includes(k) ? { dynamic: true } : v]),
  );
  return {
    ...row,
    props,
    dynamic: row.dynamic.filter((k) => names.has(k)),
    reason: row.spread
      ? "UNRESOLVED_SPREAD"
      : row.many
        ? "CONDITIONAL_OR_REPEATED"
        : undefined,
  };
}
// Reconstruct from the existing coordinator's durable receipts, never from
// UI snapshots. A divergent edit starts a new history chain for undo.
export function replayGlobals(events) {
  const state={undo:[],redo:[],results:new Map(),last:undefined};
  for(const event of events) {
    const {meta,files,change}=event;
    const {intent,ticket,inverse,beforeVersion,afterVersion}=meta;
    if(intent==="edit") {
      if(state.last?.meta.afterVersion!==beforeVersion)state.undo=[];
      state.redo=[];
    }else{
      const prior=state[intent].at(-1);
      if(!prior||prior.ticket!==ticket||prior.version!==beforeVersion||prior.restoreVersion!==afterVersion||
        JSON.stringify(prior.writes.map(w=>[w.file,w.before,w.after]))!==JSON.stringify(files))fail("RECOVERY_REQUIRED");
      state[intent].pop();
    }
    const writes=files.map(([file,before,after])=>({file,before:after,after:before}));
    const stack=intent==="undo"?state.redo:state.undo;
    stack.push({globals:true,ticket:inverse,version:afterVersion,restoreVersion:beforeVersion,writes,...writes[0],expires:Infinity});
    state.results.set(ticket,{state:"saved",transaction:change,version:afterVersion,render:"unverified",undo:state.undo.at(-1)?.ticket,redo:state.redo.at(-1)?.ticket});
    state.last=event;
  }
  return state;
}
export function componentSession(now = Date.now) {
  let state;
  return async function execute(session, input, changes, valid, notifySaved) {
    if (!valid()) fail("STALE_TARGET");
    if (state?.session !== session)
      state = { session, results: new Map(), undo: [], redo: [] };
    const s = state;
    const check = () => {
      if (!valid() || state !== s) fail("STALE_TARGET");
    };
    if (!input || Array.isArray(input) || typeof input !== "object") fail("INVALID_INPUT");
    const { op, token } = input;
    if (
      !own(
        { globals:1, scan: 1, plan: 1, status: 1, cancel: 1, commit: 1, undo: 1, redo: 1 },
        op,
      )
    )
      fail("INVALID_INPUT");
    if (op === "cancel") {
      if (token !== s.plan?.ticket || !token) fail("STALE_TARGET");
      s.plan = undefined;
      return { state: "cancelled" };
    }
    const wantsGlobals=input.globals===true||op==="globals"||s.plan?.globals&&op==="commit";
    const refreshGlobals=()=>{s.globalState=replayGlobals(changes.globalEntries?.()??[]);return s.globalState;};
    if(wantsGlobals&&op!=="globals"&&op!=="plan")refreshGlobals();
    if(wantsGlobals&&s.globalState?.results.has(token)&&["status","commit","undo","redo"].includes(op)){
      return s.globalState.results.get(token);
    }
    if(wantsGlobals&&["status","commit","undo","redo"].includes(op)){
      if(typeof token!=="string"||!/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.test(token))fail("INVALID_INPUT");
      const outcome=changes.globalOutcome?.(token);if(outcome)return outcome;
    }
    if (
      op === "status" ||
      (["commit", "undo", "redo"].includes(op) && s.results.has(token))
    ) {
      const result = s.results.get(token);
      if (!result) fail("STALE_TARGET");
      return result;
    }
    const lease = await changes.refreshedLease();
    check();
    const names = lease.authored.slice().sort();
    if (op!=="globals" && names.length > 512) fail("PROJECT_LIMIT");
    const deps = names.map((path) => ({
      path,
      revision: lease.resolve(path).revision,
    }));
    const icons = inventory(lease.root);
    const configs=["js","ts","mjs","cjs","mts","cts"].map(ext=>"tailwind.config."+ext)
      .filter(file=>lease.allowsInput?.(file)).map(path=>({path,revision:current(lease.root,path).revision}));
    const digest = (d) => hash(JSON.stringify(wantsGlobals?["globals-v2",lease.root,rootKey(lease.root),lease.inputFingerprint??null,d,configs]:[lease.projectId,d,icons,configs]));
    const version = digest(deps);
    if(op==="globals"){
      const start=input.start??0;
      if(!Number.isSafeInteger(start)||start<0||start>25000)fail("INVALID_INPUT");
      if((start||input.version)&&input.version!==version)fail("STALE_REVISION");
      const g=s.globals?.version===version?s.globals:await readGlobals(s,lease,names,version,check,configs);
      const durable = start===0?refreshGlobals():s.globalState;
      const limit=input.limit??100;
      if(!Number.isSafeInteger(limit)||limit<1||limit>1000)fail("INVALID_INPUT");
      const page=[];
      let bytes=0;
      for(const row of g.rows.slice(start,start+limit)){
        bytes+=Buffer.byteLength(JSON.stringify(row))+1;
        if(bytes>1400000)break;
        page.push(row);
      }
      return {state:"indexed",version,rows:page,issues:g.issues.slice(0,32),total:g.rows.length,...(start===0?{globalHistory:{undo:durable.undo.at(-1)?.version===version?durable.undo.at(-1).ticket:undefined,redo:durable.redo.at(-1)?.version===version?durable.redo.at(-1).ticket:undefined,stale:!!durable.last&&durable.last.meta.afterVersion!==version}}:{})};
    }
    if (op === "scan" || op === "plan") {
      if (op === "plan" && version !== input.version) fail("STALE_REVISION");
      if (s.version !== version) {
        const files = new Map();
        let size = 0;
        for (const d of deps) {
          const item = current(lease.root, d.path);
          if (item.revision !== d.revision) fail("STALE_REVISION");
          if ((size += item.bytes.length) > 8000000) fail("PROJECT_LIMIT");
          files.set(d.path, item.bytes.toString("utf8"));
        }
        const index = componentIndex(files, icons);
        for (const { row, node, p } of index.entries.values()) {
          if (!row.props) continue;
          if (row.kind !== "element")
            row.probe = marker(
              { file: row.file, revision: lease.resolve(row.file).revision },
              node.start,
            );
          const parent = p.findParent(
            (a) =>
              a.isJSXElement() &&
              a.node !== p.parent &&
              a.node.openingElement.name.type === "JSXIdentifier" &&
              /^[a-z]/.test(a.node.openingElement.name.name),
          );
          const anchor =
            row.kind === "element" && node.name.type === "JSXIdentifier"
              ? node
              : parent?.node.openingElement;
          if (anchor)
            row.anchor = marker(
              { file: row.file, revision: lease.resolve(row.file).revision },
              anchor.start,
            );
        }
        s.index = index;
        s.version = version;
      }
      const { rows, issues } = s.index;
      if (op === "scan") {
        if (
          ["search", "kind", "anchor"].some(
            (k) =>
              input[k] !== undefined &&
              (typeof input[k] !== "string" || input[k].length > 150),
          )
        )
          fail("INVALID_INPUT");
        const start = input.start ?? 0;
        if (
          !Number.isSafeInteger(start) ||
          start < 0 ||
          (input.version && input.version !== version)
        )
          fail("STALE_REVISION");
        const matching = rows.filter(
          (r) =>
            (!input.kind || input.kind === r.kind) &&
            (!input.anchor || input.anchor === r.anchor) &&
            (!input.search ||
              r.name?.toLowerCase().includes(input.search.toLowerCase())),
        );
        return {
          state: "indexed",
          version,
          rows: matching.slice(start, start + 100).map(describeSource),
          issues,
          total: matching.length,
          icons: input.icons === true ? icons : undefined,
        };
      }
      if(input.globals===true&&input.extract!==undefined){
        if(input.edits||input.edit||s.globals?.version!==version||s.globals.issues.length)fail("STALE_REVISION");
        const {groups,edits}=planExtraction(s.globals,s.index.files,input.extract);
        const writes=groups.map(({file,before,spans})=>{
          const after=applySpans(before,spans);difference(before,after);postcss.parse(after);
          return {file,before,after};
        });
        const ticket=randomUUID(),expires=now()+60000;
        s.plan={globals:true,ticket,expires,version,writes,...writes[0]};
        const details=groups.map(({file,spans})=>({file,spans,scope:"token",impact:input.extract.ids}));
        return {state:"planned",token:ticket,expires,...details[0],files:details,coverage:"static",render:"unverified",globalRevisions:writes.map(w=>({file:w.file,before:hash(w.before),after:hash(w.after)})),extraction:edits.map(({file,...edit})=>({...edit,nextRevision:hash(writes.find(w=>w.file===file).after)}))};
      }
      const edits = input.edits ?? [input.edit];
      if (
        !Array.isArray(edits) ||
        !edits.length ||
        edits.length > 32 ||
        (input.edits && input.edit)
      )
        fail("INVALID_INPUT");
      if(input.globals===true){
        if(s.globals?.version!==version||s.globals.issues.length)fail("STALE_REVISION");
        const seen=new Set();
        for(const edit of edits){
          if (!edit || typeof edit !== "object" || Array.isArray(edit)) fail("INVALID_INPUT");
          const r=s.globals.rows.find(row=>row.id===edit.id);
          if(seen.has(edit.id)||!allowed(r,edit.value)||edit.action!=="set"||edit.scope!=="token")fail("INVALID_INPUT");
          seen.add(edit.id);
        }
      }
      const groups = new Map();
      for (const edit of edits) {
        const { file, spans } = componentPatch(s.index, edit);
        const group = groups.get(file) ?? {
          file,
          spans: [],
          impact: [],
          scope: edit.scope,
        };
        const row = s.index.entries.get(edit.id).row;
        group.spans.push(...spans);
        if (group.scope !== edit.scope) group.scope = "mixed";
        group.impact.push(
          ...(row.consumers ??
            rows
              .filter((x) => x.candidate === row.id || x.definition === row.id)
              .map((x) => x.id)),
        );
        groups.set(file, group);
      }
      const files = [...groups.values()];
      const writes = files.map(({ file, spans }) => {
        const before = s.index.files.get(file),
          after = applySpans(before, spans);
        difference(before, after);
        if (file.endsWith(".css")) postcss.parse(after);
        else jsx(after);
        return { file, before, after };
      });
      const ticket = randomUUID(),
        expires = now() + 60000;
      s.plan = { globals:input.globals===true,ticket, expires, version, writes, ...writes[0] };
      return {
        state: "planned",
        ...(input.globals===true ? { globalRevisions: writes.map(w=>({file:w.file,before:hash(w.before),after:hash(w.after)})) } : {}),
        token: ticket,
        expires,
        ...files[0],
        files,
        coverage: "static",
        render: "unverified",
      };
    }
    if (!["commit", "undo", "redo"].includes(op) || input.confirm !== true)
      fail("INVALID_INPUT");
    const store=wantsGlobals?(s.globalState??refreshGlobals()):s;
    const item = op === "commit" ? s.plan : store[op].at(-1);
    if (
      !item ||
      item.ticket !== token ||
      item.version !== version ||
      item.expires <= now()
    )
      fail("STALE_REVISION");
    const writes = item.writes ?? [item];
    const intent = op === "commit" ? "edit" : op;
    const guard = () => {
      check();
      if (item.expires <= now()) fail("STALE_TARGET");
      if(item.globals && lease.inputsCurrent?.()===false)fail("STALE_REVISION");
    };
    const next = digest(deps.map(d=>{const w=writes.find(x=>x.file===d.path);return w?{path:d.path,revision:hash(w.after)}:d;}));
    let metadata;
    if(item.globals){
      if(!changes.globalEntries)fail("UNSUPPORTED");
      const head=store.last;
      metadata={ticket:token,inverse:randomUUID(),ordinal:(head?.meta.ordinal??0)+1,previous:head?.change??null,intent,beforeVersion:version,afterVersion:next};
    }
    let transaction;
    if (writes.length > 1) {
      transaction = randomUUID();
      const before = new Map(),
        after = new Map();
      for (const w of writes) {
        if (hash(w.before) !== lease.resolve(w.file).revision)
          fail("STALE_REVISION");
        before.set(w.file, Buffer.from(w.before));
        after.set(w.file, Buffer.from(w.after));
      }
      const read = () => {
        const snapshot = new Map();
        for (const { path, revision } of deps) {
          const disk = current(lease.root, path);
          if (before.has(path)) {
            writable(disk);
            snapshot.set(path, disk.bytes);
          } else if (disk.revision !== revision) fail("STALE_REVISION");
        }
        return snapshot;
      };
      changes.claim(transaction);
      try {
        const active = () => {
          guard();
          return (
            changes.owned(transaction) && lease.valid() && lease.inputsCurrent()
          );
        };
        changes.batch(transaction, before, after, active, read,metadata);
        changes.recordMerge(lease.root, before, after, intent);
        s.plan = undefined;
      } catch (error) {
        if (
          error.reason === "RECOVERY_REQUIRED" ||
          error.message?.includes("Rollback conflict")
        ) {
          s.plan = undefined;
          s.results.set(token, { state: "uncertain", transaction });
          fail("RECOVERY_REQUIRED");
        }
        throw error;
      } finally {
        changes.release(transaction);
      }
    } else {
      const { before, after, file } = item,
        revision = lease.resolve(file).revision;
      if (hash(before) !== revision) fail("STALE_REVISION");
      const { change } = changes.begin(file, revision);
      if (op === "commit") s.plan = undefined;
      s.results.set(token, { state: "uncertain", transaction: change });
      let saved;
      try {
        saved = await changes.submit(
          change,
          after,
          async () => guard,
          undefined,
          undefined,
          {
            dependencies: deps.filter((d) => d.path !== file),
            visual: { intent },
            globals:metadata,
          },
        );
      } catch (error) {
        const outcome = await changes.outcome(change);
        if (
          outcome?.outcome !== "saved" ||
          outcome.after !== hash(after) ||
          outcome.before !== revision
        )
          throw error;
        saved = { receipt: { transaction: change } };
      }
      transaction = saved.receipt.transaction;
    }
    let result;
    if(item.globals){
      // The preliminary result is obtained from actual, durably settled
      // receipts after the catalog is refreshed below.
      result={state:"saved",transaction,version:next,render:"unverified"};
    }else{
    if (op !== "commit") s[op].pop();
    else s.redo = [];
    const history = op === "undo" ? s.redo : s.undo;
    history.push({
      globals:item.globals,
      version: next,
      ticket: randomUUID(),
      writes: writes.map(({ file, before, after }) => ({
        file,
        before: after,
        after: before,
      })),
      ...{
        file: writes[0].file,
        before: writes[0].after,
        after: writes[0].before,
      },
      expires: Infinity,
    });
    if (history.length > 20) history.shift();
    result = {
      state: "saved",
      transaction,
      version: next,
      render: "unverified",
      undo: s.undo.at(-1)?.globals===item.globals?s.undo.at(-1)?.ticket:undefined,
      redo: s.redo.at(-1)?.globals===item.globals?s.redo.at(-1)?.ticket:undefined,
    };
    s.results.set(token, result);
    while (s.results.size > 64) s.results.delete(s.results.keys().next().value);
    }
    if (writes.length > 1) {
      try {
        await changes.refreshBatch(lease.projectId);
      } catch {
        result.refreshRequired = true;
      }
    }
    if(item.globals){
      // A receipt survived the transaction even if the refresh/reply failed.
      // Preserve the token; status will recover without replaying the write.
      let recovered;
      try {recovered=refreshGlobals().results.get(token);}catch{fail("RECOVERY_REQUIRED");}
      if(!recovered||recovered.transaction!==transaction)fail("RECOVERY_REQUIRED");
      result={...recovered,refreshRequired:result.refreshRequired};
      s.results.set(token,result);
    }
    // A durable save is separate from a mounted render. Notify the owned
    // compiler once for this new receipt (never on status/idempotent replay).
    if(notifySaved){
      try{if(!await notifySaved(writes.map(w=>({path:w.file,revision:hash(w.after)}))))result.refreshRequired=true;}
      catch{result.refreshRequired=true;}
    }
    return result;
  };
}

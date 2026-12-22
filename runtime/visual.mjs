// A plan targets one authored JSX slot. Scope narrowing requires a concrete
// render path. Never persist a DOM position, generated CSS class or route guess.
import { compiledOwner, compiledSchema } from "./compiled.mjs";
import { parse } from "@babel/parser";
import traverse from "@babel/traverse";
import { z } from "zod";
import { hash } from "../src/engine/project/disk.ts";
import { resolveImport } from "../src/engine/project/analysis.ts";
import { openSources, marker } from "../dist/sites.mjs";
import { refuse } from "../src/engine/mapping/result.ts";
const walk = traverse.default ?? traverse;
const id = z.uuid(),
  digest = z.string().regex(/^[a-f0-9]{64}$/);
const ref = z.strictObject({ file: id, site: id, revision: digest });
const evidence = z.strictObject({
  compiled: compiledSchema,
  instance: id,
  document: id,
  generation: z.int().positive(),
  epoch: z.int().nonnegative(),
  routeInstance: id,
  state: z.int().nonnegative(),
  layout: z.int().nonnegative(),
  activation: z
    .strictObject({
      activation: z.int(),
      version: digest,
      id: z.string().max(128),
    })
    .nullable(),
  target: ref,
  parent: ref.nullable(),
  index: z.int().nonnegative(),
  siblings: z.int().positive(),
  parentCount: z.int().nonnegative(),
  count: z.int().positive(),
  tag: z.string().max(64),
  current: z.string().max(64),
  viewport: z.int().positive(),
});
const fields = {
  width: "width",
  height: "height",
  padding: "padding",
  "border-radius": "borderRadius",
};
const request = z.strictObject({
  proof: evidence,
  property: z.enum(Object.keys(fields)),
  value: z.int().min(0).max(10000),
  commit: z
    .strictObject({ ticket: id, scope: z.enum(["instance", "page", "global"]) })
    .optional(),
});
const stale = () =>
  refuse("STALE_TARGET", "The design changed. Check the selection again.");
const unsupported = () =>
  refuse(
    "UNSUPPORTED",
    "This element needs a separate style before it can be changed safely.",
  );
function ast(source) {
  return parse(source.text, {
    sourceType: "module",
    plugins: ["jsx", ...(/\.tsx?$/.test(source.file) ? ["typescript"] : [])],
  });
}
export function locate(source, site) {
  let found;
  walk(ast(source), {
    JSXOpeningElement(path) {
      if (marker(source, path.node.start) === site) found = path;
    },
  });
  if (!found) stale();
  return found;
}
const attr = (node, name) => node.attributes.find((a) => a.name?.name === name);
const safe = (node) =>
  !node.attributes.some((a) => a.type === "JSXSpreadAttribute") &&
  new Set(node.attributes.map((a) => a.name?.name)).size ===
    node.attributes.length;
function style(node, key) {
  if (!safe(node)) return;
  const a = attr(node, "style");
  if (!a)
    return {
      start: node.name.end,
      end: node.name.end,
      render: (v) => " style={{" + key + ": " + v + "}}",
    };
  const obj = a.value?.expression;
  if (
    obj?.type !== "ObjectExpression" ||
    obj.properties.some(
      (p) => p.type !== "ObjectProperty" || p.computed || p.shorthand,
    )
  )
    return;
  const matches = obj.properties.filter(
    (p) => (p.key.name ?? p.key.value) === key,
  );
  if (!matches.length)
    return {
      start: obj.start + 1,
      end: obj.start + 1,
      render: (v) => key + ": " + v + ", ",
    };
  const value = matches[0].value;
  if (
    matches.length !== 1 ||
    !(
      value.type === "NumericLiteral" ||
      (value.type === "StringLiteral" && /^\d+px$/.test(value.value))
    )
  )
    return;
  return { start: value.start, end: value.end, render: (v) => String(v) };
}
function root(path, source, depth = 0) {
  if (depth > 8) return false;
  // A page entry or a literal React render may be evaluated once per page.
  // Loops, callbacks and reusable parent components cannot prove isolation.
  const fn = path.getFunctionParent();
  if (fn) {
    if (
      !/^(src\/)?(app\/(.*\/)?page|pages\/(?!_|api\/).+)\.[jt]sx?$/.test(
        source.file,
      ) ||
      !fn.parentPath.isExportDefaultDeclaration()
    ) {
      if (
        !fn.isFunctionDeclaration() ||
        !fn.parentPath.isProgram() ||
        !fn.node.id
      )
        return false;
      const b = fn.parentPath.scope.getBinding(fn.node.id.name);
      if (
        !b?.constant ||
        b.referencePaths.length !== 1 ||
        !b.referencePaths[0].parentPath.isJSXOpeningElement() ||
        !root(b.referencePaths[0].parentPath, source, depth + 1)
      )
        return false;
    }
  } else {
    const render = path.findParent(
      (p) =>
        p.isCallExpression() &&
        p.node.callee.property?.name === "render" &&
        p.parentPath.isExpressionStatement() &&
        p.parentPath.parentPath.isProgram(),
    );
    const factory = render?.node.callee.object;
    if (
      factory?.type !== "CallExpression" ||
      factory.callee.type !== "Identifier"
    )
      return false;
    const b = render.scope.getBinding(factory.callee.name);
    if (
      !b?.path.isImportSpecifier() ||
      b.path.node.imported.name !== "createRoot" ||
      b.path.parentPath.node.source.value !== "react-dom/client"
    )
      return false;
  }
  for (let p = path.parentPath; p && p !== fn; p = p.parentPath) {
    if (
      p.isLoop() ||
      (p !== path.parentPath &&
        p.isJSXElement() &&
        /^[A-Z]/.test(p.node.openingElement.name.name ?? ""))
    )
      return false;
  }
  return true;
}
function forwarding(path, key) {
  const fn = path.getFunctionParent();
  if (
    !fn?.isFunctionDeclaration() ||
    !fn.node.id ||
    fn.node.params.length !== 1 ||
    !safe(path.node)
  )
    return;
  // Sibling correspondence requires one unconditional native root per call.
  if (fn.node.async || fn.node.generator || !/^[a-z]/.test(path.node.name.name))
    return;
  const statements = fn.node.body.body;
  if (
    statements.length !== 1 ||
    statements[0].type !== "ReturnStatement" ||
    statements[0].argument !== path.parentPath.node
  )
    return;
  const param = fn.node.params[0];
  if (param.type !== "ObjectPattern") return;
  const field = param.properties.find(
    (p) => p.type === "ObjectProperty" && !p.computed && p.key.name === key,
  );
  if (!field) return;
  const assignment = field.value;
  const variable =
    assignment.type === "AssignmentPattern" ? assignment.left : assignment;
  if (variable.type !== "Identifier") return;
  const object = attr(path.node, "style")?.value?.expression;
  if (
    object?.type !== "ObjectExpression" ||
    object.properties.some((p) => p.computed || p.type !== "ObjectProperty")
  )
    return;
  const props = object.properties.filter(
    (p) => p.key.name === key || p.key.value === key,
  );
  const binding = fn.scope.getBinding(variable.name);
  if (
    props.length !== 1 ||
    !binding?.constant ||
    binding.referencePaths.length !== 1 ||
    binding.referencePaths[0].node !== props[0].value
  )
    return;
  const def =
    assignment.type === "AssignmentPattern" &&
    assignment.right.type === "NumericLiteral"
      ? assignment.right
      : null;
  return { name: fn.node.id.name, fn, def };
}
function calls(container, source, component, owner, files) {
  const list = [];
  for (const child of container.get("children")) {
    if (child.isJSXText()) continue;
    if (!child.isJSXElement()) return [];
    const node = child.node.openingElement;
    const name = node.name.name;
    if (!name || !/^[A-Z]/.test(name)) return [];
    const b = child.scope.getBinding(name);
    if (!b || b.constantViolations.length) return [];
    if (source.file === owner.file) {
      if (b.path.node.start !== component.fn.node.start) return [];
    } else {
      const decl = b.path.parentPath;
      if (
        !b.path.isImportSpecifier() ||
        b.path.node.imported.name !== component.name ||
        !decl.isImportDeclaration() ||
        !decl.node.source.value.startsWith(".") ||
        !component.fn.parentPath.isExportNamedDeclaration()
      )
        return [];
      const resolved = resolveImport(
        source.file,
        decl.node.source.value,
        files,
      );
      if (resolved.length !== 1 || resolved[0] !== owner.file) return [];
    }
    list.push(node);
  }
  return list;
}
function prop(node, key) {
  if (!safe(node)) return;
  const old = attr(node, key);
  if (!old)
    return {
      start: node.name.end,
      end: node.name.end,
      render: (v) => " " + key + "={" + v + "}",
    };
  const n = old.value?.expression;
  if (n?.type === "NumericLiteral")
    return { start: n.start, end: n.end, render: String };
}
// For a local zero-argument component we can introduce an optional size
// input atomically with its use. Reject exports, types, forwarding, callbacks,
// existing overrides and anything except a single static host return.
function localInput(path, owner, proof, key, add) {
  if (
    !proof.parent ||
    proof.parent.file !== proof.target.file ||
    proof.parentCount !== 1 ||
    !/\.jsx?$/.test(owner.file) ||
    attr(path.node, "style")
  )
    return;
  const fn = path.getFunctionParent();
  if (
    !fn?.isFunctionDeclaration() ||
    !fn.parentPath.isProgram() ||
    fn.node.async ||
    fn.node.generator ||
    fn.node.params.length ||
    fn.node.body.body.length !== 1 ||
    fn.node.body.body[0].type !== "ReturnStatement" ||
    fn.node.body.body[0].argument !== path.parentPath.node
  )
    return;
  const name = fn.node.id?.name;
  if (
    !name ||
    !/^[A-Z][A-Za-z0-9_]*$/.test(name) ||
    !new RegExp("^function +" + name + "\\s*\\(\\s*\\)\\s*$").test(
      owner.text.slice(fn.node.start, fn.node.body.start),
    )
  )
    return;
  const binding = fn.parentPath.scope.getBinding(name);
  if (
    !binding?.constant ||
    !binding.referencePaths.every(
      (ref) =>
        ref.parentPath.isJSXOpeningElement() &&
        ref.parentPath.node.selfClosing &&
        safe(ref.parentPath.node) &&
        !attr(ref.parentPath.node, key),
    )
  )
    return;
  const container = locate(owner, proof.parent.site);
  if (!root(container, owner)) return;
  const list = calls(
    container.parentPath,
    owner,
    { name, fn },
    owner,
    new Set(),
  );
  if (list.length !== proof.siblings || !list[proof.index]) return;
  const at = owner.text.indexOf("(", fn.node.id.end) + 1;
  const base = [
    { start: at, end: at, render: () => "{" + key + ": quilSize}" },
    {
      start: path.node.name.end,
      end: path.node.name.end,
      render: () => " style={{" + key + ": quilSize}}",
    },
  ];
  if (fn.scope.hasBinding("quilSize") || fn.scope.hasGlobal("quilSize")) return;
  add("instance", owner, [...base, prop(list[proof.index], key)]);
  if (
    list.length > 1 &&
    list.length === proof.count &&
    container.node.name.name === "main"
  )
    add("page", owner, [...base, ...list.map((n) => prop(n, key))]);
}
function choices(lease, project, proof, key, value) {
  const [owner, parent = owner] = project.sources;
  const path = locate(owner, proof.target.site);
  if (
    path.node.name.name !== proof.tag &&
    !/^[A-Z]/.test(path.node.name.name ?? "")
  )
    stale();
  const options = new Map();
  function add(scope, source, patches) {
    if (!patches.length || patches.some((p) => !p)) return;
    let text = source.text;
    for (const p of patches.sort((a, b) => b.start - a.start))
      text = text.slice(0, p.start) + p.render(value) + text.slice(p.end);
    if (text === source.text) return;
    if (!source.file.endsWith(".css")) ast({ ...source, text });
    options.set(scope, { source, text });
  }
  if (key === "width" && proof.compiled) {
    const signal = proof.compiled;
    const patch = compiledOwner(
      signal,
      owner,
      path,
      project.sources,
      proof.current,
    );
    const isolated =
      patch.syntax === "tailwind" && proof.count === 1 && root(path, owner);
    add(isolated ? "instance" : "global", patch.source, [patch]);
    return options;
  }
  const component = forwarding(path, key);
  if (!component) {
    if (
      !/^[a-z]/.test(path.node.name.name) ||
      !safe(path.node) ||
      (attr(path.node, "className") &&
        attr(path.node, "className").value?.type !== "StringLiteral")
    )
      return options;
    // Never silently replace an unresolved utility or dynamic expression.
    if (
      key === "width" &&
      /(^|[ :])!?(w-|size-)/.test(
        attr(path.node, "className")?.value?.value ?? "",
      )
    )
      return options;
    const p = style(path.node, key);
    if (proof.count === 1 && root(path, owner)) add("instance", owner, [p]);
    else {
      add("global", owner, [p]);
      localInput(path, owner, proof, key, add);
    }
    return options;
  }
  if (!proof.parent) return options;
  const container = locate(parent, proof.parent.site);
  const nodes = calls(
    container.parentPath,
    parent,
    component,
    owner,
    new Set(lease.authored),
  );
  if (nodes.length !== proof.siblings || !nodes[proof.index]) return options;
  const selected = nodes[proof.index];
  if (!safe(selected)) return options;
  const original = attr(selected, key)?.value?.expression ?? component.def;
  if (
    original &&
    (original.type !== "NumericLiteral" ||
      proof.current !== original.value + "px")
  )
    return options;
  if (!attr(selected, key)) {
    if (component.def)
      add("global", owner, [{ ...component.def, render: String }]);
    else {
      const param = component.fn.node.params[0].properties.find(
        (p) => p.key?.name === key,
      );
      if (param?.value.type === "Identifier")
        add("global", owner, [
          {
            start: param.value.end,
            end: param.value.end,
            render: (v) => " = " + v,
          },
        ]);
    }
  }
  if (!root(container, parent) || proof.parentCount !== 1) return options;
  add("instance", parent, [prop(selected, key)]);
  // A whole-page decision is valid only for a declared page boundary.
  if (
    (container.node.name.name === "main" ||
      attr(container.node, "data-page")?.value?.type === "StringLiteral") &&
    nodes.length > 1 &&
    nodes.length === proof.count
  ) {
    const targets = nodes.filter((n) => !attr(n, key) || n === selected);
    if (targets.length > 1)
      add(
        "page",
        parent,
        targets.map((n) => prop(n, key)),
      );
  }
  return options;
}
export function visualSession(now) {
  const tickets = new Map();
  let undo;
  return async function visual(lease, session, input, cases, changes) {
    const save = async (file, revision, text) => {
      const slot = changes.begin(file, revision);
      return changes.submit(slot.change, text);
    };
    if (input?.undo && Object.keys(input).length === 1) {
      if (
        !undo ||
        undo.session !== session ||
        undo.token !== input.undo ||
        undo.id !== lease.catalog.id
      )
        stale();
      const item = undo;
      await save(item.file, item.revision, item.text);
      undo = undefined;
      return { status: "undone" };
    }
    const parsed = request.safeParse(input);
    if (!parsed.success)
      refuse("INVALID_INPUT", "Choose a whole number between 0 and 10,000.");
    const { proof, property, value, commit } = parsed.data;
    const fingerprint = hash(
      JSON.stringify([
        lease.catalog.id,
        lease.catalog.generation,
        session,
        proof,
        property,
        value,
      ]),
    );
    if (commit) {
      const grant = tickets.get(commit.ticket);
      tickets.delete(commit.ticket);
      if (!grant || grant.until <= now() || grant.fingerprint !== fingerprint)
        stale();
    }
    if (
      proof.activation &&
      !cases?.some(
        (c) =>
          !c.stale &&
          c.id === proof.activation.id &&
          c.version === proof.activation.version,
      )
    )
      stale();
    const names = new Map(
      lease.authored.map((n) => [lease.resolve(n).file, n]),
    );
    const files = [
      ...new Set(
        [proof.target, proof.parent].filter(Boolean).map((r) => {
          const name = names.get(r.file);
          if (!name || lease.resolve(name).revision !== r.revision) stale();
          return name;
        }),
      ),
    ];
    if (proof.compiled?.file) {
      const name = names.get(proof.compiled.file);
      if (
        !name ||
        !name.endsWith(".css") ||
        lease.resolve(name).revision !== proof.compiled.revision
      )
        stale();
      files.push(name);
    }
    const project = openSources(lease.root, files, [], true, lease);
    try {
      const options = choices(lease, project, proof, fields[property], value);
      project.check();
      if (!options.size) unsupported();
      if (!commit) {
        const ticket = crypto.randomUUID();
        if (tickets.size >= 32) tickets.delete(tickets.keys().next().value);
        tickets.set(ticket, { fingerprint, until: now() + 30000 });
        return { status: "ready", ticket, scopes: [...options.keys()] };
      }
      const patch = options.get(commit.scope);
      if (!patch) unsupported();
      const { source, text } = patch;
      const result = await save(source.file, source.revision, text);
      undo = {
        session,
        id: lease.catalog.id,
        file: source.file,
        revision: result.receipt.after.revision,
        text: source.text,
        token: crypto.randomUUID(),
      };
      tickets.clear();
      return { status: "saved", undo: undo.token };
    } finally {
      project.close();
    }
  };
}

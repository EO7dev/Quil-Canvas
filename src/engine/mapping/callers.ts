import type { Node } from "@babel/types";
import type { Evidence } from "../inspection/browser.ts";
import type { Callers, Call, Host } from "../runtime/callers.ts";
import type { Site } from "../runtime/instrument.ts";
import { refuse } from "./result.ts";

function uncertain(): never {
  return refuse(
    "AMBIGUOUS_SOURCE",
    "The committed call chain and original React bindings disagree.",
    "Inspect a direct invocation with an intact props object.",
  );
}
function dynamic(): never {
  return refuse(
    "DYNAMIC_SOURCE",
    "Application logic or another use controls this value.",
    "Inspect the receiving expression. Use a disposable display sample.",
  );
}
function sourceOf(host: Host | Call, node: Node) {
  return {
    file: host.source.file,
    revision: host.source.revision,
    start: node.start!,
    end: node.end!,
  };
}
function member(host: Host | Call, expr: Node) {
  const receiver = host.receiver;
  if (
    !receiver ||
    expr.type !== "MemberExpression" ||
    expr.computed ||
    expr.object.type !== "Identifier" ||
    expr.object.name !== receiver.parameter ||
    expr.property.type !== "Identifier"
  )
    return dynamic();
  const binding = receiver.fn.scope.getBinding(receiver.parameter);
  if (
    !binding?.constant ||
    binding !== host.path.scope.getBinding(receiver.parameter)
  )
    return dynamic();
  for (const ref of binding.referencePaths) {
    const parent = ref.parentPath;
    if (
      !parent?.isMemberExpression() ||
      parent.node.computed ||
      parent.node.object !== ref.node ||
      parent.node.property.type !== "Identifier" ||
      (parent.node.property.name === expr.property.name && parent.node !== expr)
    )
      return dynamic();
  }
  return expr.property.name;
}
function attribute(host: Host | Call, name: string): Node {
  const attrs = host.path.node.openingElement.attributes;
  if (attrs.some((a) => a.type === "JSXSpreadAttribute")) return dynamic();
  const found = attrs.filter(
    (a) => a.type === "JSXAttribute" && a.name.name === name,
  );
  const a = found[0];
  if (found.length !== 1 || a.type !== "JSXAttribute" || !a.value)
    return dynamic();
  return a.value.type === "JSXExpressionContainer"
    ? a.value.expression
    : a.value;
}
function literal(call: Call, expr: Node) {
  if (
    expr.type !== "StringLiteral" ||
    call.source.text.slice(expr.start! + 1, expr.end! - 1) !== expr.value
  )
    return dynamic();
  return {
    ...sourceOf(call, expr),
    start: expr.start! + 1,
    end: expr.end! - 1,
    text: expr.value,
  };
}
function display(call: Call, expr: Node, rendered: string | null) {
  if (expr.type === "ConditionalExpression") {
    const yes = literal(call, expr.consequent),
      no = literal(call, expr.alternate);
    if (yes.text === no.text || (rendered !== yes.text && rendered !== no.text))
      return uncertain();
    return {
      kind: "branch",
      branch: rendered === yes.text ? "consequent" : "alternate",
      value: rendered === yes.text ? yes : no,
      protected: [sourceOf(call, expr.test), rendered === yes.text ? no : yes],
    };
  }
  if (expr.type === "Identifier") {
    const binding = call.path.scope.getBinding(expr.name);
    if (
      !binding?.constant ||
      binding.kind !== "const" ||
      binding.referencePaths.length !== 1 ||
      binding.referencePaths[0].node !== expr ||
      !binding.path.isVariableDeclarator() ||
      binding.path.node.id.type !== "Identifier" ||
      !binding.path.node.init ||
      binding.path.parentPath.parentPath?.isExportNamedDeclaration()
    )
      return dynamic();
    return { kind: "constant", value: literal(call, binding.path.node.init) };
  }
  return { kind: "literal", value: literal(call, expr) };
}
function routeGuard(call: Call, href?: string) {
  const parent = call.path.parentPath;
  if (
    !parent.isConditionalExpression() ||
    parent.node.consequent !== call.path.node
  )
    return null;
  const test = parent.node.test;
  if (
    test.type !== "BinaryExpression" ||
    test.operator !== "===" ||
    test.right.type !== "StringLiteral"
  )
    return null;
  const left = test.left;
  if (
    left.type !== "MemberExpression" ||
    left.computed ||
    left.object.type !== "Identifier" ||
    left.object.name !== "location" ||
    call.path.scope.getBinding("location") ||
    left.property.type !== "Identifier" ||
    left.property.name !== "pathname"
  )
    return null;
  if (!href || new URL(href).pathname !== test.right.value) return uncertain();
  return test.right.value;
}
export function callerTrace(
  data: Evidence,
  site: Site | undefined,
  index: Callers | undefined,
  property: "text" | "className",
) {
  if (!index || !site || site.tag !== data.tag) return uncertain();
  const host = index.hosts.get(site.source.file + "@" + site.opening.start);
  const marker = data.calls?.[data.instance];
  if (!host || !marker || marker.length > 2048) return uncertain();
  const parts = marker.split("/");
  if (parts.length > 12) return uncertain();
  const child = host.path.node.children;
  const expr =
    property === "text"
      ? child.length === 1 && child[0].type === "JSXExpressionContainer"
        ? child[0].expression
        : dynamic()
      : attribute(host, property);
  let prop = member(host, expr);
  let expected = host.receiver.identity;
  const chain = [];
  const seen = new Set<string>();
  let repeated = false;
  for (const part of parts) {
    const [id, nonce, ...extra] = part.split(".");
    const call = index.calls.get(id);
    if (
      !nonce ||
      !/^[0-9a-f-]{36}$/.test(nonce) ||
      extra.length ||
      !call ||
      call.target !== expected ||
      seen.has(id)
    )
      return uncertain();
    seen.add(id);
    repeated ||= call.repeated;
    const supplied = attribute(call, prop);
    chain.push({
      ...sourceOf(call, call.path.node.openingElement),
      prop,
      component: expected,
    });
    if (supplied.type === "MemberExpression") {
      prop = member(call, supplied);
      expected = call.receiver!.identity;
      continue;
    }
    const rendered = property === "text" ? data.text : data.classes;
    const choice = display(call, supplied, rendered);
    if (choice.value.text !== rendered) return uncertain();
    const mountedAtCaller = data.repeated.filter((instance) =>
      data.calls?.[instance]?.split("/").some((p) => p.startsWith(id + ".")),
    ).length;
    if (
      !mountedAtCaller ||
      data.repeated.some(
        (x) => x !== data.instance && data.calls?.[x] === marker,
      )
    )
      return uncertain();
    const consumers = index.consumers.filter((c) => c.target === expected);
    if (
      !consumers.some(
        (c) =>
          c.file === call.source.file &&
          c.start === call.path.node.openingElement.start,
      )
    )
      return uncertain();
    return {
      ...choice,
      route: routeGuard(call, data.route),
      unknownRoutes: true,
      unknown: [...index.unknown],
      instance: data.instance,
      chain,
      consumers,
      mountedAtCaller,
      mountedAtHost: data.repeated.length,
      repeated: repeated || mountedAtCaller !== 1,
      readOnly: true,
      scopes: [
        {
          scope: "instance",
          enabled: false,
          reason:
            repeated || mountedAtCaller !== 1
              ? "Repeated source cannot isolate a record."
              : "Other mounts still require independent exclusion.",
        },
        {
          scope: "page",
          enabled: false,
          reason: "Route and shared layout ownership are unverified.",
        },
        {
          scope: "global",
          enabled: false,
          reason: "Other components, routes and overrides are unverified.",
        },
      ],
    };
  }
  return uncertain();
}

// Component strategies may have a non-literal host class expression. Prove
// the call separately, without treating that expression as a writable value.
export function committedMount(
  data: Evidence,
  site: Site | undefined,
  index: Callers | undefined,
) {
  if (!index || !site || site.tag !== data.tag) return uncertain();
  const host = index.hosts.get(site.source.file + "@" + site.opening.start);
  const marker = data.calls?.[data.instance];
  if (!marker || !host) return uncertain();
  const [id, nonce] = marker.split("/")[0].split(".");
  const call = index.calls.get(id);
  if (!call || call.target !== host.receiver.identity || !nonce)
    return uncertain();
  const domId = data.contexts?.[data.instance]?.domId;
  const supplied = attribute(call, "id");
  if (
    supplied.type !== "StringLiteral" ||
    !domId ||
    domId !== supplied.value ||
    member(host, attribute(host, "id")) !== "id"
  )
    return uncertain();
  const mounted = data.repeated.filter((instance) =>
    data.calls?.[instance]?.startsWith(id + "."),
  );
  return {
    component: call.target,
    caller: call.path.node.openingElement.start,
    selected: domId,
    instance: data.instance,
    route: data.route ? new URL(data.route).pathname : null,
    viewport: JSON.parse(data.viewport)[0],
    repeated: call.repeated || mounted.length !== 1,
  };
}

// A direct style prop has the same ownership requirements as text. No
// evaluating callbacks, fallbacks, conditional props or theme access here.
export function styleCaller(
  data: Evidence,
  site: Site,
  index: Callers | undefined,
  prop: string,
) {
  const mount = committedMount(data, site, index);
  if (!index || mount.repeated) return uncertain();
  const host = index.hosts.get(site.source.file + "@" + site.opening.start);
  const id = data.calls?.[data.instance]?.split(".")[0];
  const call = id && index.calls.get(id);
  if (!host || !call) return uncertain();
  const name = member(host, attribute(host, prop));
  const value = display(call, attribute(call, name), data.computed.width);
  if (value.kind === "branch" || !/^\d+px$/.test(value.value.text))
    return dynamic();
  return value.value;
}

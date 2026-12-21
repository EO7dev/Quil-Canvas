import { parse } from "@babel/parser";
import { traverse } from "@babel/types";
import { basename } from "node:path";
import { snapshot, fault } from "./transaction.mjs";
import { verifyImpact, replace } from "./scoped.mjs";

// Only explicit, revision-bound source slots are eligible. A rendered class,
// tag name or count cannot add a new source slot to a trusted project profile.
function slots(text, profile) {
  const ast = parse(text, {
    sourceType: "module",
    plugins: ["jsx", "typescript"],
  });
  const found = {};
  traverse(ast, (node, ancestors) => {
    if (node.type !== "StringLiteral") return;
    for (const [scope, spec] of Object.entries(profile.slots)) {
      if (
        node.start + 1 !== spec.start ||
        node.end - 1 !== spec.end ||
        node.value !== spec.expected ||
        text.slice(spec.start, spec.end) !== node.value
      )
        continue;
      const fn = ancestors.findLast(
        (a) => a.node.type === "FunctionDeclaration",
      )?.node;
      if (!fn || fn.id?.name !== spec.owner) continue;
      const parent = ancestors.at(-1)?.node;
      if (scope === "instance") {
        const attr = ancestors.findLast(
          (a) => a.node.type === "JSXAttribute",
        )?.node;
        const opening = ancestors.findLast(
          (a) => a.node.type === "JSXOpeningElement",
        )?.node;
        if (
          !attr ||
          attr.name.name !== spec.prop ||
          opening?.start !== spec.caller ||
          opening.attributes.some((a) => a.type === "JSXSpreadAttribute")
        )
          continue;
        if (
          parent !== attr &&
          !(
            parent.type === "ConditionalExpression" &&
            parent[spec.branch] === node
          )
        )
          continue;
      } else {
        if (
          parent?.type !== "VariableDeclarator" ||
          parent.init !== node ||
          parent.id.name !== spec.binding ||
          ancestors.at(-2)?.node.kind !== "const"
        )
          continue;
        if (scope === "global" && spec.owner !== profile.definition) continue;
        if (scope === "page" && spec.owner !== profile.page) continue;
      }
      found[scope] = true;
    }
  });
  return found;
}
export function componentResolver({ file, profile, inspect, render }) {
  const policy = structuredClone(profile);
  let verified, binding;
  return async () => {
    const current = await snapshot(file);
    if (current.revision !== policy.revision) throw fault("STALE_REVISION");
    const identity = await inspect();
    if (
      identity.component !== policy.component ||
      identity.pageOwner !== policy.page ||
      identity.selected !== policy.selected ||
      identity.route !== policy.route ||
      identity.slot !== policy.slot
    )
      throw fault("STALE_TARGET");
    if (policy.context) {
      for (const key of [
        "project",
        "generation",
        "theme",
        "conditions",
        "repeated",
      ])
        if (
          JSON.stringify(policy.context[key]) !== JSON.stringify(identity[key])
        )
          throw fault("STALE_TARGET");
    }
    const range = policy.range;
    if (binding && binding !== JSON.stringify(identity))
      throw fault("STALE_TARGET");
    binding = JSON.stringify(identity);
    if (!verified) {
      const found = slots(current.text, policy);
      if (policy.library) {
        const evidence = identity.style;
        const expected = policy.slots.global;
        const mounted = policy.members?.[policy.route]?.filter((id) =>
          policy.componentUses.includes(id),
        );
        const consumers = evidence?.consumers;

        if (
          !evidence ||
          evidence.kind !== "definition" ||
          evidence.library !== policy.library ||
          !expected ||
          evidence.owner?.revision !== current.revision ||
          evidence.owner.start !== expected?.start ||
          evidence.owner.end !== expected?.end ||
          evidence.owner.expected !== expected?.expected ||
          evidence.owner.file !== basename(file) ||
          !mounted?.includes(identity.selected) ||
          !Array.isArray(consumers) ||
          new Set(consumers).size !== consumers.length ||
          mounted.length !== consumers.length ||
          mounted.some((id) => !consumers.includes(id))
        )
          throw fault("AMBIGUOUS_SOURCE");
        found.global = true;
      }
      const original = await render(current.text, false);
      const offers = {};
      for (const scope of ["instance", "page", "global"]) {
        const spec = policy.slots[scope];
        const affected =
          scope === "instance"
            ? [policy.selected]
            : scope === "page"
              ? policy.pageUses
              : policy.componentUses.filter(
                  (id) => !policy.overrides.includes(id),
                );
        const o = (offers[scope] = {
          ...spec,
          syntax: policy.library ? "css-in-js" : "tailwind",
          probe: policy.probe,
          file: basename(file),
          revision: current.revision,
          affected,
          unknown: policy.unknown,
          overrides: policy.overrides,
          scope,
        });
        if (!found[scope]) o.reason = "No verified source slot for this scope.";
        else if (policy.unknown.length)
          o.reason = "Consumer coverage is incomplete.";
        else if (
          scope === "instance" &&
          (identity.repeated || identity.caller !== spec.caller)
        )
          o.reason = "The invocation cannot isolate a single record.";
        else if (
          scope === "page" &&
          (policy.sharedLayout ||
            policy.overrides.some((id) => affected.includes(id)))
        )
          o.reason =
            "Shared layout or protected override prevents complete page coverage.";
        else if (!affected.includes(policy.selected))
          o.reason = "The selected instance overrides this default.";
        else {
          try {
            const source = replace(current.text, o, policy.probe);
            const candidate = await render(source, false);
            verifyImpact(original, candidate, affected, range, policy.probe, {
              ...identity,
              members: policy.members,
            });
          } catch (error) {
            if (error.code !== "INVALID_PATCH") throw error;
            o.reason =
              "The isolated build changed protected uses or missed intended uses.";
          }
        }
      }
      verified = offers;
    }
    const fresh = await inspect();
    if (JSON.stringify(fresh) !== JSON.stringify(identity))
      throw fault("STALE_TARGET");
    return {
      identity: {
        ...identity,
        caller: String(identity.caller),
        members: policy.members,
      },
      range,
      offers: verified,
    };
  };
}

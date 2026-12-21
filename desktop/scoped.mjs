import { randomUUID } from "node:crypto";
import { basename } from "node:path";
import { transactions, snapshot, fault } from "./transaction.mjs";

const scopes = ["instance", "page", "global"];
const names = ["caller-literal", "page-provider", "component-default"];
function requireProof(ok, code = "INVALID_PATCH") {
  if (!ok) throw fault(code);
}
function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}
function freeze(x) {
  if (x && typeof x === "object") {
    Object.freeze(x);
    for (const v of Object.values(x)) freeze(v);
  }
  return x;
}
function dimensions(matrix) {
  return matrix.map((sample) => ({
    route: sample.route,
    width: sample.width,
    items: sample.items,
  }));
}
export function verifyImpact(before, after, affected, range, pixels, identity) {
  requireProof(same(range, [768, 1024]));
  const routes = new Set(before.map((s) => s.route));
  requireProof(routes.has(identity.route));
  if (identity.members)
    requireProof(
      same([...routes].sort(), Object.keys(identity.members).sort()),
    );
  for (const route of routes) {
    const samples = before.filter((s) => s.route === route);
    requireProof(
      same(
        samples.map((s) => s.width),
        [767, 768, 900, 1023, 1024, 1280],
      ),
    );
    if (identity.members)
      requireProof(
        same(
          samples[0].items.map((i) => i.id).sort(),
          [...identity.members[route]].sort(),
        ),
      );
    for (const sample of samples)
      requireProof(
        same(
          sample.items.map((i) => i.id),
          samples[0].items.map((i) => i.id),
        ),
      );
  }
  requireProof(before.length > 0 && before.length === after.length);
  const touched = new Set();
  for (const [i, sample] of before.entries()) {
    const candidate = after[i];
    requireProof(
      sample.width === candidate.width &&
        sample.route === candidate.route &&
        sample.items.length === candidate.items.length,
    );
    const active =
      sample.width >= range[0] &&
      (range[1] === null || sample.width < range[1]);
    const seen = new Set();
    for (const [j, original] of sample.items.entries()) {
      requireProof(!seen.has(original.id));
      seen.add(original.id);
      const updated = candidate.items[j];
      if (active && affected.includes(original.id)) {
        requireProof(
          original.width !== pixels &&
            same({ ...original, width: pixels }, updated),
        );
        touched.add(original.id);
      } else requireProof(same(original, updated));
    }
  }
  requireProof(same([...touched].sort(), [...affected].sort()));
}
export function replace(source, token, pixels) {
  requireProof(
    Number.isSafeInteger(pixels) && pixels >= 1 && pixels <= 360,
    "UNSAFE_LAYOUT",
  );
  const { start, end, expected } = token;
  requireProof(
    Number.isSafeInteger(start) &&
      start >= 0 &&
      Number.isSafeInteger(end) &&
      end > start &&
      source.slice(start, end) === expected,
  );
  if (token.syntax === "css-in-js") {
    requireProof(
      token.scope === "global"
        ? /^\d+px$/.test(expected)
        : expected === "initial",
    );
    return source.slice(0, start) + pixels + "px" + source.slice(end);
  }
  if (expected === "inherit" && ["instance", "page"].includes(token.scope))
    return (
      source.slice(0, start) + "md:w-[" + pixels + "px]" + source.slice(end)
    );
  if (token.assignments) {
    const choice = token.assignments[pixels];
    const valid = /^md:w-\[var\(--[a-z][a-z0-9-]*\)\]$/;
    requireProof(
      valid.test(expected) && typeof choice === "string" && valid.test(choice),
    );
    return source.slice(0, start) + choice + source.slice(end);
  }
  const match = /^((?:[a-z]+:){0,2}w-)(?:\d+|\[\d+px\])(!?)$/.exec(expected);
  requireProof(match);
  return (
    source.slice(0, start) +
    match[1] +
    "[" +
    pixels +
    "px]" +
    match[2] +
    source.slice(end)
  );
}

// Construct in the trusted desktop process. The app preview receives none
// of these functions. Resolve and render are host adapters for a known project.
export async function scopedEdits({
  file,
  dependencies,
  resolve,
  render,
  ask,
}) {
  const tx = transactions(file, { dependencies });
  const recovery = await tx.recover();
  requireProof(
    ["clean", "original-intact"].includes(recovery.result),
    "RECOVERY_REQUIRED",
  );
  const undo = [],
    redo = [];
  let active = null,
    saving = false,
    pending = null;
  async function evidence() {
    await tx.check();
    const src = await snapshot(file);
    const evidence = await resolve();
    const { identity, range, offers } = evidence;
    requireProof(
      identity &&
        [
          "project",
          "session",
          "document",
          "instance",
          "component",
          "caller",
          "slot",
          "route",
          "pageOwner",
          "theme",
        ].every((k) => typeof identity[k] === "string" && identity[k]) &&
        Array.isArray(identity.conditions) &&
        identity.conditions.length &&
        Number.isFinite(identity.viewport) &&
        range.length === 2 &&
        identity.viewport >= range[0] &&
        (range[1] === null || identity.viewport < range[1]),
      "STALE_TARGET",
    );
    const inputs = await Promise.all(
      [file, ...dependencies].map(async (name) => ({
        file: basename(name),
        revision: (await snapshot(name)).revision,
      })),
    );
    const choices = scopes.map((scope, i) => {
      const o = offers[scope];
      const reason =
        scope !== "instance" && o?.scope !== scope
          ? "No verified " + names[i] + " for this component."
          : o?.reason ||
            (!o
              ? "No verified " + names[i] + " in this component."
              : o.unknown?.length
                ? "Consumer coverage is incomplete."
                : null);
      if (!reason) {
        requireProof(
          o.file === basename(file) &&
            o.revision === src.revision &&
            o.affected.length &&
            new Set(o.affected).size === o.affected.length &&
            o.affected.includes(identity.selected) &&
            !(o.overrides ?? []).some((id) => o.affected.includes(id)),
        );
        if (scope === "instance") requireProof(o.affected.length === 1);
        replace(src.text, o, o.probe ?? 300);
      }
      return {
        scope,
        strategy: names[i],
        syntax: o?.syntax ?? "tailwind",
        source: !reason
          ? { file: o.file, revision: o.revision, start: o.start, end: o.end }
          : null,
        affected: o?.affected ?? [],
        overrides: o?.overrides ?? [],
        unknown: o?.unknown ?? [],
        reason,
      };
    });
    return freeze(
      structuredClone({
        version: "0.2",
        identity,
        choices,
        range,
        property: "width",
        dependencies: inputs,
        offers,
        before: src.text,
      }),
    );
  }
  async function recheck(a) {
    requireProof(a === active, "STALE_TARGET");
    const latest = await evidence();
    requireProof(a === active && same(latest, a.context), "STALE_TARGET");
  }
  function cancel() {
    requireProof(!saving, "BUSY");
    active = null;
  }
  async function begin() {
    requireProof(!active && !saving && !pending, "BUSY");
    const a = { command: randomUUID(), sequence: 0 };
    active = a;
    try {
      const ctx = await evidence();
      requireProof(a === active, "STALE_TARGET");
      a.context = ctx;
      const { before, offers, ...review } = ctx;
      const answer = await ask(freeze({ ...review, command: a.command }));
      if (answer?.scope === "cancel") {
        if (a === active) active = null;
        return null;
      }
      const scope = answer?.scope;
      requireProof(
        scopes.includes(scope) &&
          !ctx.choices.find((c) => c.scope === scope).reason,
        "SCOPE_REQUIRED",
      );
      requireProof(
        answer.command === a.command &&
          Object.keys(answer).sort().join() ===
            (scope === "instance"
              ? "command,scope"
              : "command,confirmed,scope") &&
          (scope === "instance" || answer.confirmed === true),
        "SCOPE_REQUIRED",
      );
      await recheck(a);
      a.scope = scope;
      a.handle = Object.freeze({ command: a.command });
      return a.handle;
    } catch (e) {
      if (active === a) active = null;
      throw e;
    }
  }
  function update(handle, sequence, pixels) {
    const a = active;
    requireProof(
      !saving &&
        a &&
        a.handle === handle &&
        handle &&
        Number.isSafeInteger(sequence) &&
        sequence > a.sequence,
      "STALE_TARGET",
    );
    const after = replace(a.context.before, a.context.offers[a.scope], pixels);
    a.sequence = sequence;
    a.after = after;
    a.pixels = pixels;
    return after;
  }
  async function verify() {
    const { entry, receipt, intent } = pending;
    const expected = intent === "undo" ? entry.original : entry.candidate;
    const source = intent === "undo" ? entry.before : entry.after;
    try {
      await tx.check();
      requireProof((await snapshot(file)).text === source);
      const proof = await render(source, true);
      requireProof(same(dimensions(proof), expected));
      await tx.check();
      await tx.acknowledge(receipt);
      pending = null;
      return { state: "verified", receipt };
    } catch {
      return { state: "saved-unverified", receipt };
    }
  }
  async function persist(entry, intent, command) {
    const reverse = intent === "undo";
    const checked = tx.authorize({
      before: reverse ? entry.after : entry.before,
      after: reverse ? entry.before : entry.after,
      intent,
      command,
    });
    const result = await tx.persist(checked);
    if (result.state !== "saved") return result;
    if (reverse) {
      undo.pop();
      redo.push(entry);
    } else {
      if (intent === "redo") redo.pop();
      else redo.length = 0;
      undo.push(entry);
    }
    pending = { entry, intent, receipt: result.receipt };
    return verify();
  }
  async function preview(handle) {
    const a = active;
    requireProof(
      !saving && a?.handle === handle && handle && a.after,
      "STALE_TARGET",
    );
    const { before, range, offers, identity } = a.context;
    const { after, pixels, sequence } = a;
    await recheck(a);
    const original = dimensions(await render(before, false));
    const candidate = dimensions(await render(after, false));
    verifyImpact(
      original,
      candidate,
      offers[a.scope].affected,
      range,
      pixels,
      identity,
    );
    await recheck(a);
    requireProof(sequence === a.sequence, "STALE_TARGET");
    return freeze({
      scope: a.scope,
      affected: offers[a.scope].affected,
      samples: candidate,
      sequence,
    });
  }
  async function commit(handle, sequence) {
    const a = active;
    requireProof(
      !saving &&
        a &&
        a.handle === handle &&
        handle &&
        a.after &&
        a.sequence === sequence,
      "STALE_TARGET",
    );
    requireProof(!a.checking, "BUSY");
    a.checking = true;
    const { before, range, offers } = a.context;
    const { after, pixels } = a;
    const offer = offers[a.scope];
    try {
      await recheck(a);
      if (before === after) return { state: "unchanged" };
      const original = dimensions(await render(before, false));
      const candidate = dimensions(await render(after, false));
      verifyImpact(
        original,
        candidate,
        offer.affected,
        range,
        pixels,
        a.context.identity,
      );
      await recheck(a);
      requireProof(
        sequence === a.sequence && a.after === after && !saving,
        "STALE_TARGET",
      );
      saving = true;
      return await persist(
        freeze({ before, after, original, candidate }),
        "edit",
        a.command,
      );
    } finally {
      if (active === a) {
        active = null;
        saving = false;
      }
    }
  }
  async function history(intent) {
    requireProof(!saving && !active && !pending, "BUSY");
    const reverse = intent === "undo",
      entry = (reverse ? undo : redo).at(-1);
    requireProof(entry, "HISTORY_EMPTY");
    saving = true;
    try {
      await tx.check();
      requireProof(
        (await snapshot(file)).text === (reverse ? entry.after : entry.before),
        "HISTORY_CONFLICT",
      );
      for (const [text, expected] of [
        [entry.before, entry.original],
        [entry.after, entry.candidate],
      ]) {
        requireProof(
          same(dimensions(await render(text, false)), expected),
          "HISTORY_CONFLICT",
        );
      }
      return await persist(entry, intent, randomUUID());
    } finally {
      saving = false;
    }
  }
  return {
    begin,
    preview,
    update,
    commit,
    cancel,
    undo: () => history("undo"),
    redo: () => history("redo"),
    counts: () => [undo.length, redo.length],
    async verifyAgain(transaction) {
      requireProof(
        !saving && pending?.receipt.transaction === transaction && transaction,
        "STALE_TARGET",
      );
      saving = true;
      try {
        return await verify();
      } finally {
        saving = false;
      }
    },
  };
}

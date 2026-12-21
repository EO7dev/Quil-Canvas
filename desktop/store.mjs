import { randomUUID } from "node:crypto";
import { read, edit } from "../src/engine/stylesheet.mjs";
import { ids } from "../src/engine/rules.mjs";
import { fault, transactions, snapshot } from "./transaction.mjs";

function difference(base, next) {
  for (const id of ids) {
    const before = read(base, id),
      after = read(next, id);
    for (const property of Object.keys(before)) {
      if (
        before[property] !== after[property] &&
        edit(base, id, property, after[property]) === next
      )
        return { id, property, value: after[property] };
    }
  }
  throw fault("INVALID_PATCH");
}
function valid(request) {
  const keys = "base,command,id,intent,property,scope,sequence,value";
  if (
    !request ||
    Object.keys(request).sort().join() !== keys ||
    typeof request.command !== "string" ||
    !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(request.command) ||
    !Number.isSafeInteger(request.sequence) ||
    request.sequence < 1 ||
    !["edit", "undo", "redo", "reset"].includes(request.intent) ||
    typeof request.value !== "string" ||
    typeof request.base !== "string" ||
    !ids.includes(request.id) ||
    !["width", "border-radius", "justify-self"].includes(request.property)
  )
    throw fault("INVALID_INPUT");
  if (request.scope !== "instance") throw fault("SCOPE_REQUIRED");
}

export function store(file, options = {}) {
  const tx = transactions(file, options);
  const commands = new Map(),
    undo = [],
    redo = [],
    recorded = new Set();
  let initial,
    expected,
    busy = false,
    pending,
    blocked = false;
  async function current() {
    const { text } = await snapshot(file);
    read(text, "operating");
    return text;
  }
  function record(entry) {
    if (recorded.has(entry.receipt.transaction)) return;
    const { before, after, receipt } = entry;
    expected = after;
    if (receipt.intent === "undo") {
      undo.pop();
      redo.push(before);
    } else {
      undo.push(before);
      if (receipt.intent === "redo") redo.pop();
      else redo.length = 0;
    }
    recorded.add(receipt.transaction);
    pending = entry;
  }
  async function load() {
    if (busy) throw fault("BUSY");
    if (initial === undefined) {
      const recovered = await tx.recover();
      if (recovered.result === "conflict")
        throw fault(
          "RECOVERY_REQUIRED",
          "Uncertain save. Preserve both versions and inspect the recovery journal.",
        );
      initial = expected = await current();
      if (recovered.result === "saved") {
        const entry = recovered.entry;
        read(entry.before, "operating");
        if (entry.receipt.intent !== "reset")
          difference(entry.before, entry.after);
        record(entry);
      }
    }
    return current();
  }
  async function verify() {
    const { receipt, after, before } = pending;
    try {
      await tx.check();
      if (
        (await current()) !== after ||
        (await options.verify?.(after, receipt, before)) !== true
      )
        throw fault("VERIFY_FAILED");
      await tx.check();
      await tx.acknowledge(receipt);
      pending = undefined;
      return { state: "verified", receipt };
    } catch {
      return {
        state: "saved-unverified",
        receipt,
        error:
          "Saved locally. Preview verification failed. Check the source and verify again.",
      };
    }
  }
  async function verifyAgain(transaction) {
    if (busy) throw fault("BUSY");
    if (!pending || pending.receipt.transaction !== transaction)
      throw fault("STALE_TARGET");
    busy = true;
    try {
      const result = await verify();
      const item = commands.get(result.receipt.command);
      if (item) item.result = Promise.resolve(result);
      return result;
    } finally {
      busy = false;
    }
  }
  async function run(request) {
    const { id, property, value, base, intent, command } = request;
    if (blocked || pending) throw fault("RECOVERY_REQUIRED");
    if (initial === undefined) throw fault("PROJECT_INVALID");
    await tx.check();
    if (base !== expected || base !== (await current()))
      throw fault(
        intent === "edit" ? "STALE_REVISION" : "HISTORY_CONFLICT",
        "File changed externally. Reopen before continuing.",
      );
    const next =
      intent === "edit"
        ? edit(base, id, property, value)
        : intent === "reset"
          ? initial
          : (intent === "undo" ? undo : redo).at(-1);
    if (!next) throw fault("HISTORY_EMPTY");
    if (next === base) return { state: "unchanged", command };
    if (intent === "edit") difference(base, next);
    if ((await options.preflight?.(base, next, request)) !== true)
      throw fault("UNSAFE_LAYOUT");
    const ticket = tx.authorize({ before: base, after: next, command, intent });
    const outcome = await tx.persist(ticket);
    if (outcome.state !== "saved") {
      blocked = true;
      return outcome;
    }
    record(ticket);
    return verify();
  }
  async function execute(input) {
    valid(input);
    const request = Object.freeze({ ...input });
    const key = JSON.stringify(request, Object.keys(request).sort());
    const known = commands.get(request.command);
    if (known) {
      if (known.key !== key) throw fault("ID_REUSED");
      return known.result;
    }
    if (busy) throw fault("BUSY");
    busy = true;
    const result = run(request).finally(() => {
      busy = false;
    });
    commands.set(request.command, { key, result });
    return result;
  }
  // Compatibility for host-side single-property callers. Never exposed as IPC.
  async function save(base, after) {
    if ((await load()) !== base)
      throw fault("STALE_REVISION", "File changed externally.");
    if (options.preflight || options.verify || pending || blocked || busy)
      throw fault("TRUST_REQUIRED");
    difference(base, after);
    // Standalone file clients can confirm persisted bytes only. The studio
    // always uses execute() with preview checks and a renderer receipt.
    const ticket = tx.authorize({
      before: base,
      after,
      command: randomUUID(),
      intent: "edit",
    });
    const result = await tx.persist(ticket);
    if (result.state !== "saved") throw fault("RECOVERY_REQUIRED");
    expected = after;
    await tx.acknowledge(result.receipt);
  }
  return {
    load,
    save,
    execute,
    verifyAgain,
    history: () => ({
      undo: [...undo],
      redo: [...redo],
      pending: pending?.receipt.transaction,
    }),
  };
}

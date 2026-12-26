// M08 has no writer. Keep the grant in a host closure, never in an RPC result.
import { isDeepStrictEqual } from "node:util";
import { parse } from "@babel/parser";
import postcss from "postcss";
import { hash, safe, authored } from "../src/engine/project/disk.ts";
import { commandReceiptSchema } from "../src/engine/commands/protocol.mjs";
import { applySpans } from "./transform.mjs";
import { reject } from "./coordination.mjs";

export function validateSource({
  path,
  before,
  after,
  revision,
  afterRevision,
  spans,
}) {
  if (
    !safe(path) ||
    !authored.test(path) ||
    !Array.isArray(spans) ||
    spans.some(
      (s) =>
        !s ||
        Object.keys(s).sort().join(",") !== "end,expected,replacement,start" ||
        s.expected === s.replacement,
    ) ||
    before === after ||
    hash(before) !== revision ||
    hash(after) !== afterRevision ||
    applySpans(before, spans) !== after
  )
    reject("INVALID_PATCH");
  try {
    for (const text of [before, after]) {
      if (/\.css$/i.test(path)) postcss.parse(text);
      else
        parse(text, {
          sourceType: "module",
          plugins: [
            "jsx",
            ...(/\.[cm]?tsx?$/i.test(path) ? ["typescript"] : []),
          ],
        });
    }
  } catch {
    reject("INVALID_PATCH");
  }
}

// An exact copy of the checked fields is not the in-process grant. Only
// the original handle can cross into the coordinator, and only once.
const handoffs = new WeakMap();
export function acceptValidation(handle, plan) {
  const check = handoffs.get(handle);
  if (!check) reject("INVALID_PATCH");
  handoffs.delete(handle);
  check(plan);
  return () => check(plan);
}

// The caller must first derive the plan from the current source adapter or a
// proven literal branch. Consume before awaiting to prevent concurrent reuse.
export function validationTicket(plan, now, current) {
  validateSource(plan);
  const snapshot = structuredClone(plan);
  const expires = now() + 30000;
  let live = true,
    revoked = false;
  function check(input) {
    if (revoked || now() >= expires || !current()) reject("STALE_TARGET");
    if (!isDeepStrictEqual(snapshot, input)) reject("INVALID_PATCH");
  }
  return Object.freeze({
    revoke() {
      live = false;
      revoked = true;
    },
    valid() {
      return live && now() < expires && current();
    },
    async consume(input, refresh) {
      if (!live) reject("STALE_TARGET");
      live = false;
      check(input);
      await refresh();
      check(input);
      const handle = structuredClone(snapshot);
      handoffs.set(handle, check);
      return handle;
    },
  });
}

// Only the host supplies the expected transaction and required observations.
// A provider cannot choose a smaller checklist or certify a partial rebuild.
export async function verifyOutcome(
  expected,
  receipt,
  observe,
  timeout = 6000,
) {
  const passed = [],
    failed = [],
    unchecked = [],
    observations = [];
  const result = () => ({
    state:
      failed.length || unchecked.length || !passed.length
        ? "saved-unverified"
        : "verified",
    receipt,
    passed,
    failed,
    unchecked,
    observations,
  });
  const { checks, session, receipt: bound } = expected;
  if (
    !commandReceiptSchema.safeParse(receipt).success ||
    !isDeepStrictEqual(bound, receipt) ||
    !session ||
    !checks.length ||
    new Set(checks.map((c) => c.id)).size !== checks.length
  ) {
    failed.push("receipt-or-coverage");
    unchecked.push(...checks.map((c) => c.id));
    return result();
  }
  const deadline = performance.now() + timeout;
  for (const check of checks) {
    let timer;
    try {
      const left = deadline - performance.now();
      if (left <= 0) {
        unchecked.push(check.id);
        continue;
      }
      const status = await Promise.race([
        observe(structuredClone(check), session, structuredClone(receipt)),
        new Promise((resolve) => {
          timer = setTimeout(() => resolve("timeout"), left);
        }),
      ]);
      if (performance.now() >= deadline) {
        unchecked.push(check.id);
        continue;
      }
      observations.push({
        id: check.id,
        status: ["matched", "different", "waiting", "inactive"].includes(status)
          ? status
          : "unverified",
      });
      if (status === "matched") passed.push(check.id);
      else if (status === "different") failed.push(check.id);
      else unchecked.push(check.id);
    } catch {
      unchecked.push(check.id);
    } finally {
      clearTimeout(timer);
    }
  }
  return result();
}

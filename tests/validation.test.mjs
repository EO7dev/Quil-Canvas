import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID as uuid } from "node:crypto";
import { validationTicket, verifyOutcome } from "../runtime/validation.mjs";
import { hash } from "../src/engine/project/disk.ts";

function fixture(replacement = "12") {
  const before = "const a=<div style={{padding:8}}/>",
    after = before.replace("8", replacement);
  const start = before.indexOf("8");
  return {
    project: uuid(),
    session: uuid(),
    command: uuid(),
    path: "src/App.jsx",
    file: uuid(),
    revision: hash(before),
    before,
    after,
    afterRevision: hash(after),
    scope: "instance",
    intents: [{ property: "padding", value: 12 }],
    dependencies: [{ path: "src/app.css", revision: hash("") }],
    spans: [{ start, end: start + 1, expected: "8", replacement }],
  };
}
test("M08 syntax errors, path escapes, mismatched original and extra statements get no ticket", () => {
  for (const plan of [
    fixture("12+"),
    { ...fixture(), path: "a/../x.jsx" },
    { ...fixture(), path: "/x.jsx" },
    { ...fixture(), revision: hash("different") },
    { ...fixture(), spans: [] },
    {
      ...fixture(),
      after: fixture().after + ";evil()",
      afterRevision: hash(fixture().after + ";evil()"),
    },
  ]) {
    assert.throws(
      () => validationTicket(plan, Date.now, () => true),
      /INVALID_PATCH/,
    );
  }
});
test("M08 substituted scope, value, patch, dependencies or operation burn the grant before disk checks", async () => {
  for (const change of [
    { scope: "global" },
    { command: uuid() },
    { file: uuid() },
    { session: uuid() },
    { intents: [{ property: "width", value: 12 }] },
    { dependencies: [] },
    { spans: [] },
    { extra: true },
  ]) {
    const plan = fixture(),
      grant = validationTicket(plan, Date.now, () => true);
    let reads = 0;
    await assert.rejects(
      grant.consume({ ...plan, ...change }, () => reads++),
      /INVALID_PATCH/,
    );
    await assert.rejects(
      grant.consume(plan, () => reads++),
      /STALE_TARGET/,
    );
    assert.equal(reads, 0);
  }
});
test("M08 concurrent consumption, input mutation, revocation and expiry during reinspection fail closed", async () => {
  for (const mode of ["mutation", "revocation", "expiry", "clean"]) {
    let now = 0;
    const plan = fixture(),
      grant = validationTicket(
        plan,
        () => now,
        () => true,
      );
    let done;
    const pending = grant.consume(
      plan,
      () =>
        new Promise((resolve) => {
          done = resolve;
        }),
    );
    await assert.rejects(
      grant.consume(plan, () => {}),
      /STALE_TARGET/,
    );
    if (mode === "mutation") plan.intents[0].value = 24;
    if (mode === "expiry") now = 30000;
    if (mode === "revocation") grant.revoke();
    done();
    if (mode === "clean") assert.deepEqual(await pending, plan);
    else await assert.rejects(pending, /STALE_TARGET|INVALID_PATCH/);
  }
});
test("M08 required observations remain distinct across viewport edges, explicit overrides and registered states", async () => {
  const p = fixture(),
    receipt = {
      project: p.project,
      transaction: uuid(),
      command: p.command,
      intent: "edit",
      before: { file: p.file, revision: p.revision },
      after: { file: p.file, revision: p.afterRevision },
    };
  const checks = ["767", "768", "769", "override", "loading", "error"].map(
    (id) => ({ id }),
  );
  const expected = { receipt, session: p.session, checks };
  const result = await verifyOutcome(
    expected,
    receipt,
    async ({ id }) => {
      if (id === "loading") throw Error("provider failed");
      if (id === "error") return new Promise(() => {});
      if (id === "override") return "different";
      return id === "768" ? "waiting" : "matched";
    },
    100,
  );
  assert.equal(result.state, "saved-unverified");
  assert.deepEqual(result.passed, ["767", "769"]);
  assert.deepEqual(result.failed, ["override"]);
  assert.deepEqual(result.unchecked, ["768", "loading", "error"]);
  for (const fake of [
    { command: uuid() },
    { transaction: uuid() },
    { project: uuid() },
    { after: receipt.before },
  ]) {
    let calls = 0;
    const rejected = await verifyOutcome(
      expected,
      { ...receipt, ...fake },
      () => calls++,
    );
    assert.equal(rejected.state, "saved-unverified");
    assert.equal(calls, 0);
  }
  for (const invalid of [[], [checks[0], checks[0]]]) {
    assert.equal(
      (
        await verifyOutcome(
          { ...expected, checks: invalid },
          receipt,
          () => "matched",
        )
      ).state,
      "saved-unverified",
    );
  }
  assert.equal(
    (await verifyOutcome(expected, receipt, () => "matched")).state,
    "verified",
  );
});

import { acceptValidation } from "../runtime/validation.mjs";
test("M09 the coordinator rejects copied, spent and switched validation handles and checks revocation through replacement", async () => {
  const plan = fixture();
  const grant = validationTicket(plan, Date.now, () => true);
  const handle = await grant.consume(plan, async () => {});
  assert.throws(
    () => acceptValidation(structuredClone(handle), plan),
    /INVALID_PATCH/,
  );
  const recheck = acceptValidation(handle, plan);
  assert.throws(() => acceptValidation(handle, plan), /INVALID_PATCH/);
  recheck();
  grant.revoke();
  assert.throws(recheck, /STALE_TARGET/);
  const other = await validationTicket(plan, Date.now, () => true).consume(
    plan,
    async () => {},
  );
  assert.throws(
    () => acceptValidation(other, { ...plan, path: "other.jsx" }),
    /INVALID_PATCH/,
  );
  assert.throws(() => acceptValidation(other, plan), /INVALID_PATCH/);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { store } from "../desktop/store.mjs";
const original = await readFile("example/cards.css", "utf8");
const next = original.replace("302px", "322px");
async function fixture(t, options = {}) {
  const root = await mkdtemp(join(tmpdir(), "quil-edit-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, "cards.css"),
    dep = join(root, "base.css");
  await writeFile(file, original);
  await writeFile(dep, "section {display:grid}");
  const open = () =>
    store(file, {
      dependencies: [dep],
      verify: async () => true,
      preflight: async () => true,
      ...options,
    });
  const live = open();
  await live.load();
  const command = {
    command: crypto.randomUUID(),
    scope: "instance",
    intent: "edit",
    sequence: 150,
    id: "operating",
    property: "width",
    value: "322px",
    base: original,
  };
  return {
    live,
    file,
    dep,
    open,
    command,
    bytes: () => readFile(file, "utf8"),
  };
}
test("saved-unverified tracks the receipt without another write on recovery", async (t) => {
  let writes = 0,
    ready = false;
  const f = await fixture(t, {
    verify: async () => ready,
    checkpoint(stage) {
      if (stage === "replaced") writes++;
    },
  });
  const outcome = await f.live.execute(f.command);
  assert.equal(outcome.state, "saved-unverified");
  assert.equal(await f.bytes(), next);
  assert.equal(writes, 1);
  ready = true;
  const proof = await f.live.verifyAgain(outcome.receipt.transaction);
  assert.equal(proof.state, "verified");
  assert.deepEqual(proof.receipt, outcome.receipt);
  assert.equal(writes, 1);
  assert.equal(f.live.history().undo.length, 1);
});
import { chmod } from "node:fs/promises";
import { transactions } from "../desktop/transaction.mjs";
import { gesture } from "../src/engine/gesture.mjs";
test("150 absolute updates, final sequence, duplicate release, undo, redo and external conflict", async (t) => {
  const f = await fixture(t);
  const { command } = f.command;
  const preview = gesture(original, "operating", "width", command);
  const start = performance.now();
  for (let n = 1; n <= 150; n++)
    preview.update({
      sequence: n,
      command,
      value: n === 150 ? "322px" : 216 + (n % 120) + "px",
    });
  console.log("150 absolute previews ms", performance.now() - start);
  assert.throws(
    () => preview.update({ sequence: 140, command, value: "300px" }),
    /STALE_TARGET/,
  );
  assert.throws(() => preview.finish(149), /STALE_TARGET/);
  const final = preview.finish(150);
  assert.throws(() => preview.finish(150), /STALE_TARGET/);
  const [a, b] = await Promise.all([
    f.live.execute(final),
    f.live.execute({ ...final }),
  ]);
  assert.equal(a.state, "verified");
  assert.deepEqual(a, b);
  assert.equal(await f.bytes(), next);
  assert.equal(f.live.history().undo.length, 1);
  await assert.rejects(f.live.execute({ ...final, value: "310px" }), {
    code: "ID_REUSED",
  });
  const history = (intent) =>
    f.live.execute({
      ...final,
      command: crypto.randomUUID(),
      base: intent === "undo" ? next : original,
      intent,
    });
  assert.equal((await history("undo")).state, "verified");
  assert.equal(await f.bytes(), original);
  assert.equal((await history("redo")).state, "verified");
  assert.equal(await f.bytes(), next);
  await writeFile(f.file, original);
  await assert.rejects(history("undo"), { code: "HISTORY_CONFLICT" });
  assert.equal(f.live.history().undo.length, 1);
  assert.equal(await f.bytes(), original);
});
test("no-op, cancellation, extra fields, injected styles, invalid scope, relative width", async (t) => {
  const f = await fixture(t);
  const preview = gesture(original, "operating", "width", f.command.command);
  preview.update({ command: f.command.command, sequence: 1, value: "340px" });
  assert.equal(preview.cancel(), original);
  assert.throws(() => preview.finish(1));
  for (const change of [
    { scope: "shared" },
    { scope: undefined },
    { extra: 1 },
    { sequence: 0 },
    { value: "50%" },
    { value: "322px;order:1" },
    { value: "400px" },
    { property: "position" },
  ]) {
    await assert.rejects(
      f.live.execute({ ...f.command, command: crypto.randomUUID(), ...change }),
    );
  }
  await assert.rejects(f.live.save(original, next.replace("280px", "281px")));
  const result = await f.live.execute({ ...f.command, value: "302px" });
  assert.equal(result.state, "unchanged");
  assert.deepEqual(f.live.history().undo, []);
  assert.equal(await f.bytes(), original);
});
test("before replacement dependency drift, denial, busy and guarded preflight", async (t) => {
  const f = await fixture(t);
  await writeFile(f.dep, "section {display:flex}");
  await assert.rejects(f.live.execute(f.command), { code: "STALE_REVISION" });
  const denied = await fixture(t);
  await chmod(denied.file, 0o444);
  await assert.rejects(denied.live.execute(denied.command), {
    code: "WRITE_FAILED",
  });
  const geometry = await fixture(t, { preflight: async () => false });
  await assert.rejects(geometry.live.execute(geometry.command), {
    code: "UNSAFE_LAYOUT",
  });
  for (const item of [f, denied, geometry]) {
    assert.equal(await item.bytes(), original);
    assert.equal(item.live.history().undo.length, 0);
  }
  const first = await fixture(t);
  const pending = first.live.execute(first.command);
  await assert.rejects(
    first.live.execute({ ...first.command, command: crypto.randomUUID() }),
    { code: "BUSY" },
  );
  await pending;
});
test("single-use tickets reject copies and preserve an external edit during recovery", async (t) => {
  const f = await fixture(t);
  const tx = transactions(f.file, { dependencies: [f.dep] });
  await tx.recover();
  const ticket = tx.authorize({
    command: f.command.command,
    before: original,
    after: next,
    intent: "edit",
  });
  await assert.rejects(tx.persist({ ...ticket }), { code: "INVALID_PATCH" });
  await assert.rejects(tx.persist({ ...ticket, after: "injected" }), {
    code: "INVALID_PATCH",
  });
  assert.equal((await tx.persist(ticket)).state, "saved");
  await assert.rejects(tx.persist(ticket), { code: "INVALID_PATCH" });
  const after = f.open();
  assert.equal(await after.load(), next);
  assert.equal(after.history().undo.length, 1);
  assert.equal(
    (await after.verifyAgain(ticket.receipt.transaction)).state,
    "verified",
  );
  assert.equal(await f.bytes(), next);
  const conflict = await fixture(t, {
    checkpoint: async (stage) => {
      if (stage === "replaced") await writeFile(conflict.file, "external");
    },
  });
  const outcome = await conflict.live.execute(conflict.command);
  assert.equal(outcome.state, "uncertain");
  await assert.rejects(conflict.open().load(), { code: "RECOVERY_REQUIRED" });
  assert.equal(await conflict.bytes(), "external");
  assert.equal(conflict.live.history().undo.length, 0);
});
test("interrupted replacement, external edit at the final check and lost acknowledgement", async (t) => {
  for (const stage of ["prepared", "replaced"]) {
    const f = await fixture(t, {
      checkpoint: (step) => {
        if (stage === step) throw Error("lost reply");
      },
    });
    if (stage === "prepared") {
      await assert.rejects(f.live.execute(f.command), /lost reply/);
      assert.equal(await f.bytes(), original);
    } else {
      const result = await f.live.execute(f.command);
      assert.equal(result.state, "verified");
      assert.equal(await f.bytes(), next);
    }
  }
  const f = await fixture(t, {
    checkpoint: async (step) => {
      if (step === "prepared") await writeFile(f.file, "other");
    },
  });
  assert.equal((await f.live.execute(f.command)).state, "uncertain");
  assert.equal(await f.bytes(), "other");
});
import { spawnSync } from "node:child_process";
test("process exit with a durable journal reconciles once on restart", async (t) => {
  for (const boundary of ["journaled", "replaced"]) {
    const f = await fixture(t);
    const script = `import {store} from "./desktop/store.mjs"
 const service=store(${JSON.stringify(f.file)},{dependencies:[${JSON.stringify(f.dep)}],preflight:async()=>true,checkpoint(stage){if(stage===${JSON.stringify(boundary)})process.exit(82)}})
 await service.load()
 await service.execute(${JSON.stringify(f.command)})`;
    const child = spawnSync(process.execPath, [
      "--input-type=module",
      "-e",
      script,
    ]);
    assert.equal(child.status, 82, child.stderr.toString());
    const fresh = f.open();
    const expected = boundary === "journaled" ? original : next;
    assert.equal(await fresh.load(), expected);
    assert.equal(await fresh.load(), expected);
    assert.equal(fresh.history().undo.length, boundary === "journaled" ? 0 : 1);
    if (boundary === "replaced")
      assert.equal(
        (await fresh.verifyAgain(fresh.history().pending)).state,
        "verified",
      );
    assert.equal(await f.bytes(), expected);
  }
});

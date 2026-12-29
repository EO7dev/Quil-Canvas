import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import {
  mkdtemp,
  rm,
  writeFile,
  unlink,
  symlink,
  readFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { fixture, jsx, css } from "./live-support.mjs";
import { coordinator } from "../runtime/coordination.mjs";
import { hash } from "../src/engine/project/disk.ts";
import { compareText } from "../runtime/diff.mjs";
import { changeRegistry } from "../runtime/change-registry.mjs";

async function setup(t, checkpoint) {
  const { root, id, registry, write } = await fixture(t);
  const state = await mkdtemp(join(tmpdir(), "quil-code-"));
  const c = coordinator(registry, () => id, { state, checkpoint });
  t.after(async () => {
    c.clearReview();
    await rm(state, { recursive: true, force: true });
  });
  async function save(text, path = "main.jsx") {
    await c.refreshedLease();
    const revision = hash(await readFile(join(root, path)));
    const change = c.begin(path, revision).change;
    return c.submit(change, text);
  }
  return { root, c, id, state, write, save, review: c.reviewCode };
}
test("consecutive edits, dirty baseline, individual snapshots, verification and exact restoration", async (t) => {
  const { save, review, c } = await setup(t);
  assert.deepEqual(await review("count"), { count: 0 });
  const first = await save(jsx + " // first");
  c.verifyCode({
    state: "verified",
    verification: "matched",
    receipt: first.receipt,
  });
  await save(jsx + " // second");
  await save(css + "\nbody{}", "app.css");
  const { files } = await review("list");
  assert.equal(files.length, 2);
  const [f, g] = files;
  assert.equal(f.history[0].verified, true);
  assert.equal(f.history[1].verified, false);
  assert.equal(f.history[1].origin, "Agent");
  assert.equal(f.added, 1);
  assert.equal(f.removed, 1);
  assert.equal((await review(f.id)).rows[0].old, jsx);
  assert.equal((await review(f.id)).rows[0].next, jsx + " // second");
  assert.equal(
    (await review(f.id + ":" + f.history[1].id)).rows[0].old,
    jsx + " // first",
  );
  for (const query of [
    "../main.jsx",
    f.path,
    f.id + ":",
    f.id + ":../",
    g.id + ":" + f.history[0].id,
    f.id + ":x:y",
  ])
    await assert.rejects(review(query));
  await save(jsx);
  assert.equal((await review("count")).count, 1);
  assert.equal((await review("list")).files[0].changed, false);
  await save(css, "app.css");
  assert.equal((await review("count")).count, 0);
  await c.refreshedLease();
  c.clearReview();
  await assert.rejects(review(f.id));
  assert.deepEqual(await review("list"), { files: [] });
});
test("cancel, identical content, malformed text and guard failure never appear in Code", async (t) => {
  const { c, save, review } = await setup(t);
  const begin = () => c.begin("main.jsx", hash(jsx)).change;
  const id = begin();
  c.cancel(id);
  await assert.rejects(c.submit(id, "late"));
  await assert.rejects(save(jsx), /NO_CHANGE/);
  await assert.rejects(save("\0"), /INVALID_PATCH/);
  await assert.rejects(
    c.submit(begin(), "invalid", () => {
      throw Error("layout");
    }),
  );
  assert.deepEqual(await review("list"), { files: [] });
});
for (const phase of ["staged", "renamed", "published", "readback"]) {
  test("transaction interrupted at " + phase, async (t) => {
    const { save, c, review } = await setup(t, (point) => {
      if (point === phase) throw Error("interrupted");
    });
    await assert.rejects(save("export default 2"));
    if (phase === "readback") {
      await assert.rejects(review("count"), /RECOVERY_REQUIRED/);
      return;
    }
    assert.equal(
      (await review("count")).count,
      ["renamed", "published"].includes(phase) ? 1 : 0,
    );
  });
}
test("disk drift, missing files and link substitution do not expose outside bytes", async (t) => {
  const { root, save, review, write, state } = await setup(t);
  await save(jsx + " // saved");
  const [{ id }] = (await review("list")).files;
  await write("main.jsx", "external data");
  const result = await review(id);
  assert.equal(result.disk, "external");
  assert(!JSON.stringify(result).includes("external data"));
  await unlink(join(root, "main.jsx"));
  assert.equal((await review(id)).disk, "missing");
  const target = join(state, "outside");
  await writeFile(target, "private");
  await symlink(target, join(root, "main.jsx"));
  assert.equal((await review(id)).disk, "missing");
});
test("unknown or corrupt receipts fail closed and never grant another project access", async (t) => {
  const { c, save, root, state, review } = await setup(t);
  const { receipt } = await save(jsx + " // saved");

  await writeFile(
    join(state, hash(root), receipt.transaction + "-saved.json"),
    "{}",
  );
  await assert.rejects(review("list"));
});
test("review metadata handles repeated delivery, undo, hybrid and intervening external changes", async () => {
  const r = changeRegistry("unused"),
    project = crypto.randomUUID(),
    lease = { projectId: project };
  const a = {
    project,
    path: "a.ts",
    change: crypto.randomUUID(),
    before: "a",
    after: "b",
    reviewed: { intents: [{ property: "color" }] },
  };
  r.saved(a);
  r.saved(a);
  await assert.rejects(r.review({ projectId: crypto.randomUUID() }, "list"));
  assert.equal((await r.review(lease, "count")).count, 1);
  r.saved(
    {
      ...a,
      change: crypto.randomUUID(),
      reviewed: undefined,
      before: "x",
      after: "a",
    },
    { intent: "undo" },
  );
  assert.equal((await r.review(lease, "count")).count, 0);
  r.close();
});
test("diff preserves CRLF, Unicode, file boundaries, missing final newline and unequal replacements", () => {
  for (const [a, b] of [
    ["", "a\n"],
    ["hello\n", ""],
    ["👀\r\n", "👀\n"],
    ["x", "x\n"],
    ["a\nb\nc\n", "a\nz\n"],
    ["<script>", "<style>"],
  ]) {
    const patch = compareText(a, b);
    assert.equal(patch.rows.map((r) => r.old ?? "").join(""), a);
    assert.equal(patch.rows.map((r) => r.next ?? "").join(""), b);
    assert(!patch.limited);
  }
});
test("large source collapses unchanged regions and bounds extreme inputs", () => {
  const same = "x\n".repeat(48000);
  const p = compareText(same + "a\n" + same, same + "b\n" + same);
  assert.equal(p.rows.length, 9);
  assert.equal(p.rows[4].a, 48001);
  assert(compareText("a".repeat(450000), "b").limited);
  assert(compareText("a\n".repeat(5000), "b\n".repeat(5000)).limited);
});

test("concurrent file and list polls serialize and cannot cross close", async (t) => {
  const { save, review, c } = await setup(t);
  await save(jsx + " // update");
  const {
    files: [{ id }],
  } = await review("list");
  const [list, detail, second] = await Promise.all([
    review("list"),
    review(id),
    review("list"),
  ]);
  assert.equal(list.files[0].id, id);
  assert.deepEqual(second, list);
  assert.ok(detail.rows.length);
  const pending = [review("list"), review(id)];
  c.clearReview();
  for (const result of await Promise.allSettled(pending))
    assert.equal(result.status, "rejected");
});
test("code badge remains readable during external source invalidation without granting writes", async (t) => {
  const { c, write, review } = await setup(t);
  await write("main.jsx", jsx + " // outside");
  assert.deepEqual(await review("count"), { count: 0 });
  assert.throws(() => c.begin("main.jsx", hash(jsx)));
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { revision } from "../desktop/transaction.mjs";
import { scopedEdits } from "../desktop/scoped.mjs";
const before = '<Card className="md:w-80" />';
const start = before.indexOf("md:");
async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), "scope-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, "main.jsx");
  await writeFile(file, before);
  const identity = {
    project: root,
    session: "s",
    document: "d",
    instance: "i",
    selected: "first",
    component: "C",
    caller: "call",
    slot: "root",
    pageOwner: "Billing",
    viewport: 900,
    route: "/billing",
    theme: "light",
    conditions: ["md"],
  };
  const data = {
    identity,
    range: [768, 1024],
    offers: {
      instance: {
        file: "main.jsx",
        revision: revision(before),
        start,
        end: start + 7,
        expected: "md:w-80",
        affected: ["first"],
      },
    },
  };
  const host = {
    answer: (review) => ({ command: review.command, scope: "instance" }),
    render(text) {
      return [767, 768, 900, 1023, 1024, 1280].map((width) => ({
        route: "/billing",
        width,
        items: [
          {
            id: "first",
            width: text === before || width < 768 || width >= 1024 ? 320 : 336,
          },
          { id: "second", width: 320 },
        ],
      }));
    },
  };
  const engine = await scopedEdits({
    file,
    dependencies: [],
    resolve: async () => data,
    ask: (review) => host.answer(review),
    render: (text, disk) => host.render(text, disk),
  });
  return {
    host,
    engine,
    data,
    file,
    async intact() {
      assert.equal(await readFile(file, "utf8"), before);
      assert.deepEqual(engine.counts(), [0, 0]);
    },
  };
}
test("legacy, forged, unavailable and replayed decisions cannot grant edits", async (t) => {
  const { host, engine, intact } = await setup(t);
  for (const bad of [
    { scope: "shared" },
    {},
    { scope: "workspace" },
    { scope: "page", confirmed: true },
    { scope: "global", confirmed: true },
    { scope: "instance", page: "reports" },
    { scope: "instance", command: "old" },
  ]) {
    host.answer = (review) => ({ command: review.command, ...bad });
    await assert.rejects(engine.begin(), { code: "SCOPE_REQUIRED" });
  }
  let answer;
  host.answer = (r) => (answer ??= { scope: "instance", command: r.command });
  const first = await engine.begin();
  engine.update(first, 1, 336);
  engine.cancel();
  await assert.rejects(engine.begin(), { code: "SCOPE_REQUIRED" });
  await assert.rejects(engine.commit(first, 1), { code: "STALE_TARGET" });
  await intact();
});
test("frozen context, cross-project and cross-session handles", async (t) => {
  for (const field of [
    "theme",
    "session",
    "viewport",
    "document",
    "instance",
    "project",
    "route",
    "caller",
    "slot",
    "conditions",
    "pageOwner",
  ]) {
    const { data, engine, intact } = await setup(t);
    const handle = await engine.begin();
    engine.update(handle, 1, 336);
    data.identity[field] =
      field === "conditions" ? ["sm"] : field === "viewport" ? 901 : "changed";
    await assert.rejects(engine.commit(handle, 1), { code: "STALE_TARGET" });
    await intact();
  }
  const a = await setup(t),
    b = await setup(t);
  const handle = await a.engine.begin();
  await b.engine.begin();
  assert.throws(() => b.engine.update(handle, 1, 336));
  await a.intact();
  await b.intact();
});
test("no abandoned or incomplete compilation can issue a ticket", async (t) => {
  for (const mode of [
    "missing",
    "protected",
    "cancel",
    "external",
    "newConsumer",
  ]) {
    const { data, engine, host, file, intact } = await setup(t);
    const handle = await engine.begin();
    engine.update(handle, 1, 336);
    const render = host.render;
    host.render = async (text) => {
      const rows = render(text);
      if (text !== before) {
        if (mode === "missing") rows.splice(0, 1);
        if (mode === "protected") rows[0].items[1].width = 321;
        if (mode === "cancel") engine.cancel();
        if (mode === "external") await writeFile(file, "external");
        if (mode === "newConsumer") data.offers.instance.affected.push("other");
      }
      return rows;
    };
    await assert.rejects(engine.commit(handle, 1));
    if (mode !== "external") await intact();
    else assert.equal(await readFile(file, "utf8"), "external");
  }
});
test("a compiler returning the same incomplete sample set twice must fail", async (t) => {
  const { engine, host, intact } = await setup(t);
  const handle = await engine.begin();
  engine.update(handle, 1, 336);
  const render = host.render;
  host.render = (text) => render(text).slice(2, 3);
  await assert.rejects(engine.commit(handle, 1), { code: "INVALID_PATCH" });
  await intact();
});

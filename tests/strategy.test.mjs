import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { componentResolver } from "../desktop/component.mjs";
import { scopedEdits, replace } from "../desktop/scoped.mjs";
import { revision } from "../desktop/transaction.mjs";
const src =
  'function Billing(){return <Card id="a" width={paid?"md:w-[var(--normal)]":"md:w-64"}/>}';
const expected = "md:w-[var(--normal)]",
  start = src.indexOf(expected);
const slot = {
  prop: "width",
  caller: src.indexOf("<Card"),
  owner: "Billing",
  branch: "consequent",
  expected,
  start,
  end: start + expected.length,
  assignments: { 336: "md:w-[var(--wide)]" },
};
test("a token reassignment stays in an existing approved branch", () => {
  const result = replace(src, slot, 336);
  assert.equal(result, src.replace("--normal", "--wide"));
  assert.throws(() => replace(src, slot, 337));
  assert.throws(() =>
    replace(src, { ...slot, assignments: { 336: "md:w-[336px]" } }, 336),
  );
});
test("unknown route, shared template and repeated owner block only proven unsafe choices", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "strategy-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, "main.jsx");
  await writeFile(file, src);
  const profile = {
    revision: revision(src),
    component: "ui#Card",
    definition: "Card",
    page: "Billing",
    route: "/billing",
    selected: "a",
    slot: "root",
    probe: 336,
    range: [768, 1024],
    members: { "/billing": ["a"] },
    pageUses: ["a"],
    componentUses: ["a"],
    overrides: [],
    unknown: [],
    slots: { instance: slot },
  };
  const id = {
    component: profile.component,
    pageOwner: profile.page,
    selected: "a",
    route: profile.route,
    slot: "root",
    caller: slot.caller,
    viewport: 900,
    theme: "base",
    conditions: ["md"],
    document: "d",
    project: root,
    session: "s",
    instance: "i",
  };
  const render = (text) =>
    [767, 768, 900, 1023, 1024, 1280].map((width) => ({
      route: "/billing",
      width,
      items: [
        {
          id: "a",
          width: width >= 768 && width < 1024 && text !== src ? 336 : 320,
        },
      ],
    }));
  const resolve = (policy, identity) =>
    componentResolver({
      file,
      profile: policy,
      inspect: async () => identity,
      render,
    });
  const repeated = await resolve(profile, { ...id, repeated: true })();
  assert.match(repeated.offers.instance.reason, /record/);
  const hidden = await resolve(
    { ...profile, unknown: ["lazy", "nested/:id", "portal"] },
    id,
  )();
  assert.match(hidden.offers.instance.reason, /incomplete/);
  const proof = await resolve(profile, id)();
  assert.equal(proof.offers.instance.reason, undefined);
  const ask = (review) => ({ scope: "instance", command: review.command });
  let mismatch = true;
  const engine = await scopedEdits({
    file,
    dependencies: [],
    resolve: resolve(profile, id),
    ask,
    render: (text, disk) => {
      const samples = render(text);
      if (disk && mismatch) samples[0].items[0].width = 999;
      return samples;
    },
  });
  const h = await engine.begin();
  engine.update(h, 1, 336);
  await engine.preview(h);
  engine.cancel();
  await assert.rejects(engine.commit(h, 1));
  const fresh = await engine.begin();
  engine.update(fresh, 1, 336);
  const result = await engine.commit(fresh, 1);
  assert.equal(result.state, "saved-unverified");
  mismatch = false;
  assert.equal(
    (await engine.verifyAgain(result.receipt.transaction)).state,
    "verified",
  );
  assert.deepEqual(engine.counts(), [1, 0]);
  assert.equal((await engine.undo()).state, "verified");
  await writeFile(file, src + "//external");
  await assert.rejects(engine.redo(), { code: "HISTORY_CONFLICT" });
  assert.equal(await readFile(file, "utf8"), src + "//external");
});
test("a shared layout or a page provider leaking into Reports disables the page option", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "providers-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, "main.jsx");
  const text =
    'function Billing(){const width="inherit";return <Card width={width}/>}';
  await writeFile(file, text);
  const start = text.indexOf("inherit");
  const policy = {
    component: "C",
    page: "Billing",
    selected: "b1",
    route: "/billing",
    slot: "root",
    pageUses: ["b1"],
    componentUses: ["b1", "r1"],
    members: { "/billing": ["b1"], "/reports": ["r1"] },
    revision: revision(text),
    range: [768, 1024],
    probe: 336,
    overrides: [],
    unknown: [],
    slots: {
      page: {
        owner: "Billing",
        binding: "width",
        start,
        end: start + 7,
        expected: "inherit",
      },
    },
  };
  const inspect = async () => ({
    component: "C",
    pageOwner: "Billing",
    selected: "b1",
    route: "/billing",
    slot: "root",
    caller: 1,
  });
  const render = (body) =>
    Object.keys(policy.members).flatMap((route) =>
      [767, 768, 900, 1023, 1024, 1280].map((width) => ({
        width,
        route,
        items: [
          {
            id: policy.members[route][0],
            width: body === text || width < 768 || width >= 1024 ? 320 : 336,
          },
        ],
      })),
    );
  const resolver = componentResolver({
    file,
    profile: policy,
    inspect,
    render,
  });
  assert.match((await resolver()).offers.page.reason, /protected/);
  const layout = componentResolver({
    file,
    profile: { ...policy, sharedLayout: true },
    inspect,
    render,
  });
  assert.match((await layout()).offers.page.reason, /Shared layout/);
});

test("a CSS-in-JS scope requires the exact live set for the selected route", async (t) => {
  const root = await mkdtemp(join(tmpdir(), "style-receipt-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, "main.jsx");
  const text = 'const Skin=styled.article({width:"320px"})';
  await writeFile(file, text);
  const start = text.indexOf("320px");
  const owner = {
    file: "main.jsx",
    revision: revision(text),
    expected: "320px",
    start,
    end: start + 5,
  };
  const profile = {
    revision: owner.revision,
    library: "@emotion/styled",
    slots: { global: owner },
    selected: "a",
    page: "Billing",
    route: "/billing",
    slot: "root",
    component: "Card",
    componentUses: ["a", "b", "c"],
    pageUses: ["a", "b"],
    members: { "/billing": ["a", "b", "other"], "/reports": ["c"] },
  };
  for (const consumers of [
    [],
    ["a"],
    ["b"],
    ["a", "b", "b"],
    ["a", "b", "c"],
    ["a", "other"],
  ]) {
    const style = {
      kind: "definition",
      library: profile.library,
      owner,
      consumers,
    };
    const inspect = () => ({
      selected: "a",
      pageOwner: "Billing",
      route: "/billing",
      component: "Card",
      slot: "root",
      style,
    });
    const resolve = componentResolver({
      file,
      profile,
      inspect,
      render: () => assert.fail("unverified set reached compilation"),
    });
    await assert.rejects(resolve(), { code: "AMBIGUOUS_SOURCE" });
  }
  assert.equal(await readFile(file, "utf8"), text);
});

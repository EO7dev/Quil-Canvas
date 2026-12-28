import test from "node:test";
import assert from "node:assert/strict";
import { join, delimiter } from "node:path";
import { tmpdir } from "node:os";
import {
  writeFileSync,
  mkdtempSync,
  symlinkSync,
  readFileSync,
  existsSync,
} from "node:fs";
import { agentWorkspace, preference } from "../scripts/agents.mjs";
import { commit, clean, parse, changes } from "../scripts/agent-files.mjs";
import { snapshot } from "../scripts/visual-review.mjs";
const content = "start\nb\nc\nd\nend\n",
  next = content.replace("start", "proposed");
const proposal = (path = "app.tsx", text = next) => ({
  name: "A",
  route: "/new",
  files: [{ path, content: text }],
});
const q = {
  kind: "Edit state",
  prompt: "Add retries",
  context: "button",
  provider: "codex",
  route: "/",
  count: 1,
  parent: "",
};
function setup(t) {
  const root = mkdtempSync(join(tmpdir(), "test-quil-"));
  const put = (p, v) => writeFileSync(join(root, p), v);
  put("app.tsx", content);
  put(".env", "DO_NOT_SHARE");
  const w = agentWorkspace(root),
    ctx = {
      active: () => true,
      session: "session",
      cases: [{ label: "Expired" }],
    };
  t.after(async () => {
    await w.close();
    clean(root);
  });
  const ask = (action, fields = {}) =>
    w.request({ ...q, action, ...fields }, ctx);
  const add = async (p = proposal()) => {
    await ask("brief");
    const r = await ask("import", { json: JSON.stringify(p) });
    assert.ok(!r.error, r.error);
    return r.status.drafts.at(-1).id;
  };
  const review = async (id) => (await ask("review", { id })).plan;
  return { root, put, ask, add, review, w, ctx };
}
test("malformed proposals, links, config, ambiguous paths and unsafe states", (t) => {
  const { root } = setup(t),
    base = snapshot(root);
  for (const p of [
    "../a.ts",
    "/file.jsx",
    "\\a.ts",
    ".env.js",
    "app.js/../a.ts",
    "node_modules/a.ts",
    "scripts/cli.js",
    "vite.config.ts",
    "src/CON.jsx",
    "APP.tsx",
    "a.js\u0000.ts",
    "package.json",
    "build/a.ts",
    "a.ts.",
  ]) {
    assert.throws(() => parse(JSON.stringify(proposal(p)), base), p);
  }
  for (const item of [
    null,
    { ...proposal(), files: [] },
    { ...proposal(), route: "//external" },
    { ...proposal(), route: "/\\external" },
    {
      ...proposal(),
      states: [{ label: "a", route: "/", steps: [{ evaluate: "x" }] }],
    },
    { ...proposal(), files: proposal().files.concat(proposal().files) },
    proposal("app.tsx", content),
    proposal("x.ts", "a".repeat(200001)),
  ])
    assert.throws(() => parse(JSON.stringify(item), base));
  assert.throws(() => changes(base, new Map()));
  symlinkSync(join(root, "app.tsx"), join(root, "link.ts"));
  assert.throws(() => snapshot(root));
  assert.throws(() => preference(["--agent", "bad"]));
});
test("brief expiry, isolated forks, stale reviews, three-way merge and undo", async (t) => {
  const { put, ask, add, review, root } = setup(t);
  const handoff = await ask("brief");
  assert.match(handoff.brief, /Expired/);
  assert.doesNotMatch(handoff.brief, /DO_NOT_SHARE/);
  put("other.ts", "external");
  assert.match(
    (await ask("import", { json: JSON.stringify(proposal()) })).error,
    /Stale/,
  );
  const id = await add(),
    first = await review(id);
  assert.match(first.files[0].diff, /proposed/);
  await ask("brief", { parent: id });
  const result = await ask("import", {
    parent: id,
    json: JSON.stringify(proposal("new/Page.tsx", "export default 1")),
  });
  assert.equal(result.status.drafts[1].files.length, 2);
  assert.equal(existsSync(join(root, "new/Page.tsx")), false);
  put("app.tsx", content.replace("end", "independent"));
  assert.match((await ask("apply", first)).error, /Stale/);
  const plan = await review(id);
  assert.match(plan.files[0].diff, /proposed/);
  const r = await ask("apply", plan);
  assert.ok(r.status.undo);
  assert.equal(
    readFileSync(join(root, "app.tsx"), "utf8"),
    next.replace("end", "independent"),
  );
  put("other.ts", "later");
  assert.match((await ask("undo", { token: r.status.undo })).error, /Stale/);
  put("other.ts", "external");
  assert.ok(!(await ask("undo", { token: r.status.undo })).error);
  assert.equal(
    readFileSync(join(root, "app.tsx"), "utf8"),
    content.replace("end", "independent"),
  );
  put("app.tsx", "unrelated");
  assert.match(
    (await ask("review", { id: result.status.drafts[1].id })).error,
    /Overlapping/,
  );
});
test("rollback on failed second file and expired session", async (t) => {
  const { root, ask, ctx } = setup(t);
  const before = snapshot(root),
    after = new Map(before);
  after.set("app.tsx", Buffer.from(next));
  after.set("app.tsx/x.ts", Buffer.from("bad"));
  assert.throws(() => commit(root, before, after, () => true));
  assert.equal(readFileSync(join(root, "app.tsx"), "utf8"), content);
  ctx.active = () => false;
  assert.match((await ask("brief")).error, /Session changed/);
});
test(
  "four CLI processes, stream framing, fail closed, cancellation and cleanup",
  { skip: process.platform === "win32" },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "quil-cli-")),
      old = process.env.PATH;
    t.after(() => {
      process.env.PATH = old;
      clean(dir);
    });
    process.env.PATH = dir + delimiter + old;
    const profile = {
      CODEX_HOME: dir,
      HTTPS_PROXY: "http://localhost:9999",
      SSL_CERT_FILE: join(dir, "test.pem"),
      QUIL_PRIVATE_SENTINEL: "not-for-agents",
    };
    for (const [key, value] of Object.entries(profile)) {
      const prior = process.env[key];
      t.after(() => {
        if (prior === undefined) delete process.env[key];
        else process.env[key] = prior;
      });
      process.env[key] = value;
    }
    const raw = JSON.stringify(proposal());
    const cli = (cmd, code) =>
      writeFileSync(join(dir, cmd), "#!" + process.execPath + "\n" + code, {
        mode: 0o755,
      });
    for (const cmd of ["claude", "codex", "agy", "opencode"]) {
      const response =
        cmd === "agy"
          ? JSON.stringify({ response: raw })
          : cmd === "opencode"
            ? JSON.stringify({ type: "text", part: { text: raw } })
            : raw;
      const allowed = cmd === "codex";
      const checkEnv =
        "if(process.env.QUIL_PRIVATE_SENTINEL)process.exit(8);" +
        Object.entries(profile)
          .slice(0, 3)
          .map(
            ([k, v]) =>
              "if(process.env." +
              k +
              "!==" +
              (allowed ? JSON.stringify(v) : "undefined") +
              ")process.exit(7);",
          )
          .join("");
      cli(
        cmd,
        checkEnv +
          'const fs=require("node:fs");if(!fs.existsSync("app.tsx")||fs.existsSync(".env"))process.exit(9);console.log(' +
          JSON.stringify(response) +
          ")",
      );
    }
    const { ask, w } = setup(t);
    const wait = async () => {
      for (let n = 0; n < 120; n++) {
        const r = await ask("status");
        if (!r.status.job) return r.status;
        await new Promise((r) => setTimeout(r, 50));
      }
      assert.fail("hung job");
    };
    let n = 0;
    for (const provider of ["claude", "codex", "antigravity", "opencode"]) {
      assert.ok((await ask("generate", { provider })).status.job);
      const s = await wait();
      assert.equal(s.drafts.length, ++n, s.problem);
    }
    cli("codex", 'console.log("malformed")');
    await ask("generate");
    assert.match((await wait()).problem, /Invalid/);
    cli("codex", 'console.error("private error");process.exit(2)');
    await ask("generate");
    assert.match((await wait()).problem, /Agent failed/);
    cli(
      "codex",
      'console.error("private error: Read-only file system");process.exit(1)',
    );
    await ask("generate");
    const failure = (await wait()).problem;
    assert.match(failure, /CODEX_HOME/);
    assert.doesNotMatch(failure, /private error/);
    cli("codex", "setInterval(()=>{},10000)");
    await ask("generate");
    assert.match((await ask("generate")).error, /cancel/);
    assert.equal((await ask("cancel")).status.problem, "Cancelled");
    await w.reset();
    assert.equal((await ask("status")).status.drafts.length, 0);
  },
);
test("discovery suggests transitions without writes and rejects executable steps", async (t) => {
  const { ask, root } = setup(t);
  const kind = "Discover states",
    states = [
      {
        label: "Retry",
        route: "/pay",
        steps: [{ click: "#retry" }],
        expect: "#pending",
      },
    ];
  await ask("brief", { kind });
  const result = await ask("import", {
    kind,
    json: JSON.stringify({ states }),
  });
  assert.match(result.status.signals[0], /Retry/);
  assert.deepEqual(result.status.drafts, []);
  assert.equal(readFileSync(join(root, "app.tsx"), "utf8"), content);
  await ask("brief", { kind });
  states[0].steps = [{ eval: "process.exit()" }];
  assert.match(
    (await ask("import", { kind, json: JSON.stringify({ states }) })).error,
    /Expected JSON/,
  );
});
test("approval cannot be forged or replayed across sessions and drafts", async (t) => {
  const { ask, add, review, ctx, w } = setup(t);
  const id = await add(),
    first = await review(id),
    second = await add(proposal("other.js", "1"));
  assert.match((await ask("apply", { ...first, id: second })).error, /Stale/);
  assert.match((await ask("apply", { id, token: "guess" })).error, /Stale/);
  ctx.session = "lost";
  assert.match((await ask("apply", first)).error, /Expired/);
  await w.reset();
  assert.match((await ask("apply", first)).error, /Unknown/);
});

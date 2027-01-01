import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  symlinkSync,
  cpSync,
} from "node:fs";
import { sessions } from "../scripts/sessions.mjs";
import { visualReview } from "../scripts/visual-review.mjs";
import { fixture, studio, jsx } from "./live-support.mjs";
import { hash } from "../src/engine/project/disk.ts";
function temp(t) {
  const dir = mkdtempSync(join(tmpdir(), "quil review "));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}
function setup(t) {
  const root = join(temp(t), "project folder");
  const git = (...args) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  cpSync("practice", root, {
    recursive: true,
    filter: (p) => !p.includes("node_modules"),
  });
  git("init", "-b", "main");
  git("config", "user.name", "Quil Test");
  git("config", "user.email", "test@example.com");
  writeFileSync(join(root, ".gitignore"), "node_modules\n");
  git("add", ".");
  git("commit", "-qm", "initial");
  return { root, git, manager: sessions(root) };
}
test("sessions preserve the original, survive restart, checkpoint, refuse dirty removal and wrong branches", (t) => {
  const { root, manager, git } = setup(t);
  const session = manager.create(),
    second = manager.create(),
    id = session.id;
  assert.equal(manager.list().length, 2);
  assert.throws(() => manager.read("../main"));
  assert.throws(() => manager.submit(id), /checkpoint/);
  assert.throws(() => manager.checkpoint(id, "empty"), /changes/);
  writeFileSync(join(session.tree, "main.jsx"), "new");
  assert.equal(sessions(root).read(id).base, git("rev-parse", "HEAD"));
  assert.throws(() => manager.remove(id), /unsaved/);
  writeFileSync(join(session.tree, "new.jsx"), "new");
  assert.throws(() => manager.checkpoint(id, "bad"), /stage/);
  rmSync(join(session.tree, "new.jsx"));
  assert.notEqual(manager.checkpoint(id, "Revised"), session.base);
  assert.throws(() => manager.remove(id));
  assert.equal(git("status", "--porcelain"), "");
  assert.equal(git("branch", "--show-current"), "main");
  assert.equal(
    readFileSync(join(root, "main.jsx"), "utf8"),
    readFileSync(join(second.tree, "main.jsx"), "utf8"),
  );
  manager.remove(second.id);
  assert.deepEqual(manager.list(), [id]);
  git("-C", session.tree, "switch", "-q", "-c", "unexpected");
  assert.throws(() => manager.read(id), /branch changed/);
});
test("dirty, detached, missing and non-Git projects never fall through to direct editing", (t) => {
  const { root, manager, git } = setup(t);
  writeFileSync(join(root, "main.jsx"), "pending");
  assert.throws(() => manager.create(), /stash/);
  assert.equal(readFileSync(join(root, "main.jsx"), "utf8"), "pending");
  git("switch", "-q", "--detach");
  assert.throws(() => manager.create());
  assert.throws(() => sessions(temp(t)));
  assert.throws(() => manager.read("000000000000"));
});
test("visual rejects traversal, unsupported sizes, unknown states, dependencies and links", async (t) => {
  const dir = temp(t);
  writeFileSync(join(dir, "index.html"), "hello");
  const review = visualReview(dir);
  for (const route of [
    "//evil",
    "https://example.org",
    "/../test",
    "/a?b",
    "/%2f",
    "/\\host",
  ]) {
    assert.ok(
      (await review(JSON.stringify({ route, id: "", width: 390 }), [])).error,
    );
  }
  assert.ok((await review("{}", [])).error);
  assert.ok(
    (await review(JSON.stringify({ route: "/", width: 500, id: "" }), []))
      .error,
  );
  assert.ok(
    (
      await review(
        JSON.stringify({ route: "/", width: 390, id: "fake" }),
        [],
        async () => ({}),
      )
    ).error,
  );
  writeFileSync(join(dir, "package.json"), "{}");
  assert.match(
    (await review(JSON.stringify({ route: "/", width: 390, id: "" }), []))
      .error,
    /Dependencies/,
  );
  symlinkSync(join(dir, "index.html"), join(dir, "outside.js"));
  assert.ok((await review("status", [])).error);
});
test(
  "resumed Git baseline renders Orbit fixture and detects concurrent changes",
  { timeout: 70000 },
  async (t) => {
    const { manager } = setup(t),
      session = manager.create();
    symlinkSync(
      resolve("practice/node_modules"),
      join(session.root, "node_modules"),
      "junction",
    );
    const file = join(session.root, "app.css");
    writeFileSync(
      file,
      readFileSync(file, "utf8") + "\nbody {filter:invert(1)}",
    );
    manager.checkpoint(session.id, "invert");
    const review = visualReview(session.root, manager.read(session.id));
    const state = {
      id: "orbit.review",
      fixture: "review",
      adapter: "orbit",
      kind: "fixture",
      route: "/payments",
      expected: "review",
      version: "fixture-version",
    };
    const request = JSON.stringify({ ...state, width: 768 });
    const capture = () => review(request, [state], async () => state);
    const result = await capture();
    assert.ok(result.before, result.error);
    assert.equal(Buffer.from(result.before, "base64").readUInt32BE(16), 768);
    assert.notEqual(result.before, result.after);
    const next = capture();
    assert.match((await capture()).error, /already running/);
    writeFileSync(file, "body{}");
    assert.match((await next).error, /changed during capture/);
  },
);
test(
  "Code renders a real pair below the patch, switches views and invalidates stale images",
  { timeout: 75000 },
  async (t) => {
    const f = await fixture(t);
    const { runtime, page, launch, click, errors } = await studio(t, f.root, {
      writes: true,
      review: visualReview(f.root),
    });
    await launch();
    await runtime.agent("connect");
    await click("Code");
    await page.getByText("No saved edits in this session.").waitFor();
    const { change } = await runtime.agent("begin_change", {
      path: "main.jsx",
      revision: hash(jsx),
    });
    await runtime.agent("submit_patch", {
      change,
      content: jsx.replace("Hello Quil", "After Quil"),
    });
    await page.locator(".qcAdd").first().waitFor({timeout:20000});
    const panel = page.locator(".qCompare");
    await panel.getByLabel("Comparison viewport").selectOption("390");
    await click("Capture");
    const img = panel.locator("img");
    await img.first().waitFor({ timeout: 30000 });
    assert.equal(await img.count(), 2);
    assert.notEqual(
      await img.first().getAttribute("src"),
      await img.last().getAttribute("src"),
    );
    await click("Slider");
    await panel.getByRole("slider").press("ArrowRight");
    assert.equal(await panel.getByRole("slider").inputValue(), "51");
    await click("Side by side");
    await f.write("app.css", "article { color:red }");
    await panel.getByText(/This comparison is out of date/).waitFor({timeout:15000});
    assert.equal(await img.count(), 0);
    assert.deepEqual(errors, []);
  },
);
test("submission stops before push on auth failure, stops before PR on rejection, and targets the original branch", (t) => {
  const { manager, git } = setup(t),
    s = manager.create();
  writeFileSync(join(s.root, "app.css"), "body{}");
  manager.checkpoint(s.id, "update styles");
  git("remote", "add", "origin", "https://github.com/example/project.git");
  const calls = [];
  function fake(fail) {
    return (cwd, program, args) => {
      assert.equal(cwd, s.tree);
      calls.push([program, ...args]);
      if (args[0] === fail) throw Error("failed " + fail);
      return "ok";
    };
  }
  assert.throws(() => manager.submit(s.id, fake("auth")), /auth/);
  assert.equal(calls.length, 1);
  calls.length = 0;
  assert.throws(() => manager.submit(s.id, fake("push")), /push/);
  assert.equal(calls.length, 2);
  calls.length = 0;
  assert.throws(() => manager.submit(s.id, fake("pr")), /pr/);
  assert.equal(manager.read(s.id).name, s.name);
  calls.length = 0;
  assert.equal(manager.submit(s.id, fake()), "ok");
  assert.deepEqual(calls[1], [
    "git",
    "push",
    "origin",
    "refs/heads/" + s.name + ":refs/heads/" + s.name,
  ]);
  assert.deepEqual(calls[2], [
    "gh",
    "pr",
    "create",
    "--repo",
    "example/project",
    "--base",
    "main",
    "--head",
    s.name,
    "--fill",
  ]);
  git(
    "remote",
    "set-url",
    "--push",
    "origin",
    "https://github.com/other/project.git",
  );
  assert.throws(() => manager.submit(s.id, fake()), /matching GitHub/);
});
test("cleanup refuses ignored secrets", (t) => {
  const { manager } = setup(t),
    s = manager.create();
  writeFileSync(join(s.root, ".gitignore"), "node_modules\n.env\n");
  writeFileSync(join(s.root, ".env"), "private");
  manager.checkpoint(s.id, "ignore secrets");
  assert.throws(() => manager.remove(s.id), /ignored/);
  assert.equal(readFileSync(join(s.root, ".env"), "utf8"), "private");
});
test("stale scenarios and missing browser refuse to fabricate screenshots", async (t) => {
  const root = temp(t);
  writeFileSync(join(root, "index.html"), "hello");
  const review = visualReview(root),
    query = { route: "/", width: 1440, id: "stale", version: "old" };
  assert.ok(
    (
      await review(
        JSON.stringify(query),
        [{ ...query, stale: true }],
        async () => query,
      )
    ).error,
  );
  const previous = process.env.CHROMIUM;
  try {
    process.env.CHROMIUM = join(root, "missing");
    assert.match(
      (await review(JSON.stringify({ ...query, id: "" }), [])).error,
      /Chromium/,
    );
  } finally {
    if (previous) process.env.CHROMIUM = previous;
    else delete process.env.CHROMIUM;
  }
});

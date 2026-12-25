import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  rm,
  rename,
} from "node:fs/promises";
import { writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { createRegistry } from "../dist/project.cjs";
import { marker } from "../dist/sites.mjs";
import { hash } from "../src/engine/project/disk.ts";
import { commandSession } from "../runtime/commands.mjs";
import { coordinator } from "../runtime/coordination.mjs";
import { visualSession } from "../runtime/visual.mjs";
import {
  commandResultSchema,
  commandRequestSchema,
} from "../src/engine/commands/protocol.mjs";

const uuid = randomUUID;
const literal =
  '\uFEFFimport React from "react";\r\nimport {createRoot} from "react-dom/client";\r\nimport "./app.css";\r\n// Preserve café, 🧭, and unrelated comments exactly.\r\nfunction App(){return <article style={{width:200,padding:16,color:"red"}}>Card</article>}\r\ncreateRoot(document.getElementById("root")).render(<App/>);\r\n';
const shared =
  'import React from "react";\r\nimport {createRoot} from "react-dom/client";\r\nimport {Card} from "./Card.jsx";\r\nfunction App(){return <main><Card/><Card/></main>}\r\ncreateRoot(document.getElementById("root")).render(<App/>);\r\n';
const card =
  "/* café 🧭 */\r\nexport function Card({padding=16}) {return <article style={{width:200,padding}}>Card</article>}\r\n";
const css =
  "\uFEFF.card { padding: 16px; color: red }\r\n/* unrelated café 🧭 */\r\n";

function gate() {
  let open, entered;
  const waiting = new Promise((resolve) => {
    entered = resolve;
  });
  const held = new Promise((resolve) => {
    open = resolve;
  });
  return {
    waiting,
    open,
    async hold() {
      entered();
      await held;
    },
  };
}
async function fixture(t, options = {}) {
  const base = await mkdtemp(resolve(".test-commands-")),
    root = join(base, "app"),
    state = join(base, "state");
  await mkdir(root);
  t.after(() => rm(base, { recursive: true, force: true }));
  await writeFile(
    join(root, "package.json"),
    JSON.stringify({
      name: "commands",
      scripts: { dev: "vite" },
      packageManager: "npm@11",
      dependencies: { vite: "*", react: "*", "react-dom": "*" },
    }),
  );
  await writeFile(
    join(root, "index.html"),
    '<div id="root"></div><script type="module" src="/main.jsx"></script>',
  );
  const kind = options.kind ?? "literal";
  const main =
    options.source ??
    (kind === "shared"
      ? shared
      : kind === "module"
        ? 'import React from "react"; import {createRoot} from "react-dom/client"; import s from "./card.module.css"; createRoot(document.getElementById("root")).render(<article className={s.card}>Card</article>);'
        : literal);
  await writeFile(join(root, "main.jsx"), main);
  await writeFile(join(root, "app.css"), "body{margin:0}\n");
  if (kind === "shared") await writeFile(join(root, "Card.jsx"), card);
  if (kind === "module") await writeFile(join(root, "card.module.css"), css);
  let registry = createRegistry();
  t.after(() => registry.shutdown());
  const [{ id }] = (
    await registry.port.discover((await registry.grant(root)).value)
  ).value;
  assert.equal((await registry.port.selectWorkspace(id, "npm")).ok, true);
  let selected = id;
  const hooks = { live: true, verification: "matched", ...options.hooks };
  const writerOptions = {
    state,
    checkpoint: (point) => hooks.checkpoint?.(point, root),
  };
  let changes = coordinator(registry, () => selected, writerOptions);
  const instance = uuid(),
    document = uuid(),
    routeInstance = uuid();
  let layout = 0,
    draft;
  const saved = [],
    restorations = [];
  async function proof() {
    const lease = await changes.refreshedLease();
    const ownerPath = kind === "shared" ? "Card.jsx" : "main.jsx";
    const text = await readFile(join(root, ownerPath), "utf8");
    const parentText =
      kind === "shared" ? await readFile(join(root, "main.jsx"), "utf8") : null;
    const target = {
      ...lease.resolve(ownerPath),
      site: marker(
        { file: ownerPath, text, revision: hash(text) },
        text.indexOf("<article"),
      ),
    };
    const parent = parentText
      ? {
          ...lease.resolve("main.jsx"),
          site: marker(
            { file: "main.jsx", text: parentText, revision: hash(parentText) },
            parentText.indexOf("<main"),
          ),
        }
      : null;
    const first = parentText?.match(/<Card\b([^>]*)\/>/)?.[1];
    const value =
      kind === "module"
        ? Number(
            (await readFile(join(root, "card.module.css"), "utf8")).match(
              /padding:\s*(\d+)px/,
            )[1],
          )
        : kind === "shared"
          ? Number(
              first?.match(/padding=\{(\d+)\}/)?.[1] ??
                text.match(/padding\s*=\s*(\d+)/)[1],
            )
          : Number(text.match(/padding\s*:\s*(\d+)/)[1]);
    return {
      compiled: null,
      external: false,
      styles: {
        sheet: kind === "module" ? lease.resolve("card.module.css") : null,
        inline: kind !== "module",
        conflict: false,
      },
      instance,
      document,
      generation: 1,
      epoch: 1,
      routeInstance,
      state: layout,
      layout,
      activation: null,
      target,
      parent,
      index: 0,
      siblings: parent ? 2 : 1,
      parentCount: parent ? 1 : 0,
      count: parent ? 2 : 1,
      tag: "article",
      current: value + "px",
      specified: value + "px",
      viewport: 1280,
      viewportHeight: 720,
      activeStates: [],
      interactionPreview: null,
      ...hooks.proof,
    };
  }
  async function inspect(session, selectedInstance, query) {
    if (hooks.inspect) await hooks.inspect(query);
    const p = await proof(),
      lease = await changes.refreshedLease();
    const report = {
      instance: p.instance,
      tool: "assess_layout_change",
      routeInstance: p.routeInstance,
      viewport: { width: p.viewport, height: p.viewportHeight },
      layout: p.layout,
      state: p.state,
      confidence: "exact",
      identity: "mounted",
      parentLayout: "block",
      boxSizing: "content-box",
      box: { width: 200, height: 50 },
      parent: { width: 1000, height: 600 },
      constraints: [
        {
          property: "padding",
          min: 0,
          max: 200,
          measured: Number(p.current.slice(0, -2)),
          basis: "bounded",
          issues: [],
        },
      ],
      proposal: { property: "padding", value: query.value, strategy: "fixed" },
      positioning: "flow",
      flex: null,
      alignment: null,
      assessment: {
        issues: [],
        moved: 0,
        measured: query.value,
        measurement: "simulated",
        appliedCss: query.value + "px",
      },
      sourceEditable: false,
      coverage: "mounted-only",
      ...hooks.report,
    };
    return {
      proof: p,
      report,
      snapshot: "stable-layout",
      dependencies: lease.authored.map((name) => lease.resolve(name)),
    };
  }
  const now = () => hooks.time ?? Date.now();
  const callbacks = {
    changes,
    now,
    visual: visualSession(now),
    valid: (session, project) =>
      hooks.live &&
      session === (hooks.session ?? "session") &&
      project === selected,
    async capture() {
      if (hooks.capture) {
        const captured = await hooks.capture();
        if (captured !== undefined) return captured;
      }
      return proof();
    },
    async selection() {
      if (hooks.selection) await hooks.selection();
      return hooks.selectionMissing
        ? null
        : { instance: hooks.selectedInstance ?? instance };
    },
    async restoreHistory(session, query) {
      restorations.push(query);
      if (hooks.restoreHistory)
        return hooks.restoreHistory(query, await proof());
      if (hooks.restoreRefused)
        throw Object.assign(Error(), { reason: "STALE_TARGET" });
      return proof();
    },
    inspect,
    async preview(session, payload) {
      if (hooks.preview) await hooks.preview(payload);
      if (payload.action === "cancel") {
        if (hooks.cancelFails)
          throw Object.assign(Error(), { reason: "RESET_FAILED" });
        draft = undefined;
        return payload;
      }
      if (payload.action === "begin") {
        assert.equal(draft, undefined);
        const p = await proof();
        draft = {
          command: payload.command,
          sequence: 0,
          value: Number(p.current.slice(0, -2)),
        };
        return { ...payload, value: draft.value, proof: p };
      }
      assert.equal(payload.command, draft?.command);
      if (payload.action === "update") {
        draft.sequence = payload.sequence;
        draft.value = payload.value;
        layout++;
        return {
          ...payload,
          instance: hooks.wrongInstance ? uuid() : instance,
        };
      }
      assert.equal(payload.sequence, draft.sequence);
      const last = draft;
      draft = undefined;
      layout++;
      return {
        ...payload,
        instance: hooks.wrongFinishInstance ? uuid() : instance,
        value: last.value,
        proof: await proof(),
      };
    },
    async verify(session, check) {
      saved.push(check);
      if (hooks.verify) await hooks.verify(check);
      return hooks.verification;
    },
  };
  let commands = commandSession(callbacks);
  t.after(async () => {
    hooks.cancelFails = false;
    await commands.close();
  });
  const request = async (input) => {
    const result = await commands.request(hooks.session ?? "session", input);
    assert.equal(commandResultSchema.safeParse(result).success, true);
    return result;
  };
  async function begin(scope) {
    const capability = await request({
      action: "capabilities",
      instance,
      property: "padding",
    });
    const input = {
      action: "begin",
      command: uuid(),
      capability: capability.capability,
      scope: scope ?? capability.scopes[0],
    };
    const result = await request(input);
    assert.equal(result.state, "editing", JSON.stringify(result));
    return { command: input.command, input, capability };
  }
  async function edit(value, scope) {
    const b = await begin(scope);
    assert.equal(
      (
        await request({
          action: "update",
          command: b.command,
          sequence: 1,
          value,
        })
      ).state,
      "editing",
    );
    const result = await request({
      action: "commit",
      command: b.command,
      sequence: 1,
    });
    assert.ok(
      ["verified", "saved-unverified"].includes(result.state),
      JSON.stringify(result),
    );
    return { ...b, result };
  }
  return {
    root,
    state,
    hooks,
    instance,
    request,
    begin,
    edit,
    proof,
    saved,
    restorations,
    get id() {
      return selected;
    },
    get changes() {
      return changes;
    },
    get registry() {
      return registry;
    },
    get commands() {
      return commands;
    },
    get draft() {
      return draft;
    },
    read: (path = "main.jsx") => readFile(join(root, path), "utf8"),
    async restart(fresh = false) {
      await commands.close();
      if (fresh) {
        await registry.shutdown();
        registry = createRegistry();
        const [{ id: next }] = (
          await registry.port.discover((await registry.grant(root)).value)
        ).value;
        assert.equal(
          (await registry.port.selectWorkspace(next, "npm")).ok,
          true,
        );
        selected = next;
        changes = coordinator(registry, () => selected, writerOptions);
        callbacks.changes = changes;
      }
      callbacks.visual = visualSession(now);
      commands = commandSession(callbacks);
    },
    async reopen() {
      await commands.reset();
      assert.equal((await registry.port.close(selected)).ok, true);
      const [{ id: next }] = (
        await registry.port.discover((await registry.grant(root)).value)
      ).value;
      assert.equal((await registry.port.selectWorkspace(next, "npm")).ok, true);
      selected = next;
    },
    async otherProject() {
      const other = join(base, "other");
      await mkdir(other);
      for (const name of ["package.json", "index.html", "main.jsx", "app.css"])
        await writeFile(join(other, name), await readFile(join(root, name)));
      const [{ id: otherId }] = (
        await registry.port.discover((await registry.grant(other)).value)
      ).value;
      assert.equal(
        (await registry.port.selectWorkspace(otherId, "npm")).ok,
        true,
      );
      return otherId;
    },
    select: (project) => {
      selected = project;
    },
  };
}

test("live padding accepts 150 absolute updates and persists exactly once; retries do not change the draft", async (t) => {
  const f = await fixture(t),
    b = await f.begin();
  assert.equal(await f.read(), literal);
  assert.throws(
    () => f.changes.begin("app.css", hash("body{margin:0}\n")),
    /BUSY/,
  );
  for (let sequence = 1; sequence <= 150; sequence++) {
    const result = await f.request({
      action: "update",
      command: b.command,
      sequence,
      value: sequence === 150 ? 24 : 20,
    });
    assert.equal(result.sequence, sequence);
    assert.equal(await f.read(), literal);
  }
  const duplicate = await f.request({
    action: "update",
    command: b.command,
    sequence: 1,
    value: 20,
  });
  assert.equal(duplicate.sequence, 150);
  await assert.rejects(
    f.request({ action: "update", command: b.command, sequence: 1, value: 21 }),
    (e) => e.fault.code === "ID_REUSED",
  );
  await assert.rejects(
    f.request({ action: "commit", command: b.command, sequence: 149 }),
    (e) => e.fault.code === "STALE_TARGET",
  );
  assert.equal(f.draft.value, 24);
  assert.equal(
    (await f.request({ action: "status", command: b.command })).state,
    "editing",
  );
  const committed = await f.request({
    action: "commit",
    command: b.command,
    sequence: 150,
  });
  assert.equal(committed.state, "verified");
  assert.equal(await f.read(), literal.replace("padding:16", "padding:24"));
  assert.deepEqual(committed.history, { undo: 1, redo: 0 });
  assert.equal(
    (await f.changes.events()).filter((e) => e.outcome === "saved").length,
    1,
  );
  assert.deepEqual(
    await f.request({ action: "commit", command: b.command, sequence: 150 }),
    committed,
  );
  assert.deepEqual(await f.request(b.input), committed);
  await assert.rejects(
    f.request({ ...b.input, scope: "global" }),
    (e) => e.fault.code === "ID_REUSED",
  );
});

test("cancel and no-op clear the guest draft without source or history changes", async (t) => {
  const f = await fixture(t);
  const first = await f.begin();
  await f.request({
    action: "update",
    command: first.command,
    sequence: 1,
    value: 32,
  });
  const cancelled = await f.request({
    action: "cancel",
    command: first.command,
  });
  assert.equal(cancelled.state, "unchanged");
  assert.equal(cancelled.reason, "cancel");
  assert.equal(f.draft, undefined);
  const second = await f.begin();
  await f.request({
    action: "update",
    command: second.command,
    sequence: 1,
    value: 24,
  });
  await f.request({
    action: "update",
    command: second.command,
    sequence: 2,
    value: 16,
  });
  assert.equal(
    (
      await f.request({
        action: "commit",
        command: second.command,
        sequence: 2,
      })
    ).reason,
    "no-op",
  );
  assert.equal(await f.read(), literal);
  assert.equal((await f.changes.events()).length, 0);
});

test("pending begin and undo report preparing while asynchronous evidence is blocked", async (t) => {
  const f = await fixture(t),
    ready = await f.request({
      action: "capabilities",
      instance: f.instance,
      property: "padding",
    });
  const hold = gate(),
    command = uuid();
  f.hooks.preview = (payload) =>
    payload.action === "begin" ? hold.hold() : undefined;
  const pending = f.request({
    action: "begin",
    command,
    capability: ready.capability,
    scope: ready.scopes[0],
  });
  await hold.waiting;
  assert.deepEqual(await f.request({ action: "status", command }), {
    state: "preparing",
    command,
    intent: "edit",
    history: { undo: 0, redo: 0 },
  });
  assert.equal((await f.request({ action: "history" })).active, command);
  hold.open();
  await pending;
  delete f.hooks.preview;
  await f.request({ action: "update", command, sequence: 1, value: 24 });
  await f.request({ action: "commit", command, sequence: 1 });
  const waiting = gate(),
    undo = uuid();
  f.hooks.selection = () => waiting.hold();
  const undoing = f.request({ action: "undo", command: undo });
  await waiting.waiting;
  assert.equal(
    (await f.request({ action: "status", command: undo })).state,
    "preparing",
  );
  waiting.open();
  assert.equal((await undoing).state, "verified");
  assert.equal(await f.read(), literal);
});

test("exact-byte undo and redo preserve BOM, CRLF, Unicode and comments, with one event per action", async (t) => {
  const f = await fixture(t),
    saved = await f.edit(28);
  const undo = { action: "undo", command: uuid() },
    redo = { action: "redo", command: uuid() };
  const undone = await f.request(undo);
  assert.equal(undone.state, "verified", JSON.stringify(undone));
  assert.equal(await f.read(), literal);
  assert.deepEqual(undone.history, { undo: 0, redo: 1 });
  assert.deepEqual(await f.request(undo), undone);
  const redone = await f.request(redo);
  assert.equal(redone.state, "verified", JSON.stringify(redone));
  assert.equal(await f.read(), literal.replace("padding:16", "padding:28"));
  assert.deepEqual(redone.history, { undo: 1, redo: 0 });
  assert.equal((await f.changes.events()).length, 3);
  assert.notEqual(saved.result.receipt.transaction, undone.receipt.transaction);
});

test("inserted instance and page overrides and shared global defaults round-trip through exact history", async (t) => {
  for (const scope of ["instance", "page", "global"]) {
    const f = await fixture(t, { kind: "shared" });
    const cap = await f.request({
      action: "capabilities",
      instance: f.instance,
      property: "padding",
    });
    assert.deepEqual(
      new Set(cap.scopes),
      new Set(["instance", "page", "global"]),
    );
    const saved = await f.edit(24, scope);
    assert.equal(saved.result.state, "saved-unverified");
    const authored = scope === "global" ? "Card.jsx" : "main.jsx";
    const before = scope === "global" ? card : shared;
    const after = await f.read(authored);
    assert.notEqual(after, before);
    const undone = await f.request({ action: "undo", command: uuid() });
    assert.equal(undone.state, "saved-unverified", JSON.stringify(undone));
    assert.equal(await f.read(authored), before);
    const redone = await f.request({ action: "redo", command: uuid() });
    assert.equal(redone.state, "saved-unverified", JSON.stringify(redone));
    assert.equal(await f.read(authored), after);
  }
});

test("CSS Module global padding uses the same writer and exact inverse history", async (t) => {
  const f = await fixture(t, { kind: "module" });
  const saved = await f.edit(24, "global");
  assert.equal(saved.result.state, "verified");
  assert.equal(await f.read("card.module.css"), css.replace("16px", "24px"));
  assert.equal(
    (await f.request({ action: "undo", command: uuid() })).state,
    "verified",
  );
  assert.equal(await f.read("card.module.css"), css);
  assert.equal(
    (await f.request({ action: "redo", command: uuid() })).state,
    "verified",
  );
});

test("history recovers a missing selection only through its exact current leased binding and fresh proof", async (t) => {
  for (const [kind, scope] of [
    ["shared", "instance"],
    ["shared", "page"],
    ["shared", "global"],
    ["module", "global"],
  ]) {
    const f = await fixture(t, { kind });
    await f.edit(8, scope);
    f.hooks.selectionMissing = true;
    f.hooks.restoreHistory = (query, current) => {
      assert.deepEqual(query.target, current.target);
      assert.deepEqual(query.parent, current.parent);
      for (const key of [
        "tag",
        "external",
        "index",
        "siblings",
        "parentCount",
        "count",
      ])
        assert.equal(query[key], current[key]);
      assert.equal(query.value + "px", current.current);
      assert.equal("path" in query, false);
      return current;
    };
    const undo = await f.request({ action: "undo", command: uuid() });
    assert.ok(
      ["verified", "saved-unverified"].includes(undo.state),
      JSON.stringify(undo),
    );
    const redo = await f.request({ action: "redo", command: uuid() });
    assert.ok(
      ["verified", "saved-unverified"].includes(redo.state),
      JSON.stringify(redo),
    );
    assert.equal(f.restorations.length, 2);
    assert.equal(f.restorations[0].command, undo.command);
    assert.equal(f.restorations[1].command, redo.command);
    assert.equal((await f.changes.events()).length, 3);
    assert.deepEqual(redo.history, { undo: 1, redo: 0 });
  }
});

test("history selection recovery cannot bypass an explicit selection, revoked continuity, source conflict or mismatched proof", async (t) => {
  for (const reason of ["selected", "continuity", "source", "proof"]) {
    const f = await fixture(t, { kind: "shared" });
    await f.edit(8, "global");
    const expected = await f.read("Card.jsx");
    if (reason === "selected") f.hooks.proof = { index: 1 };
    else f.hooks.selectionMissing = true;
    if (reason === "continuity") f.hooks.restoreRefused = true;
    if (reason === "source")
      await writeFile(join(f.root, "Card.jsx"), expected + "// external\r\n");
    if (reason === "proof") f.hooks.proof = { index: 1 };
    const undo = await f.request({ action: "undo", command: uuid() });
    assert.equal(undo.state, "rejected", JSON.stringify(undo));
    assert.deepEqual(undo.history, { undo: 1, redo: 0 });
    assert.equal(
      f.restorations.length,
      ["selected", "source"].includes(reason) ? 0 : 1,
    );
    assert.equal(
      await f.read("Card.jsx"),
      reason === "source" ? expected + "// external\r\n" : expected,
    );
    assert.equal((await f.changes.events()).length, 1);
  }
});

test("immediate redo waits for the exact previous own render without replaying a source write", async (t) => {
  const f = await fixture(t, { kind: "shared" });
  await f.edit(24, "page");
  const edited = await f.read(),
    oldRender = await f.proof();
  const undo = await f.request({ action: "undo", command: uuid() });
  assert.equal(undo.state, "saved-unverified", JSON.stringify(undo));
  assert.equal(await f.read(), shared);
  const rendered = gate();
  let captures = 0;
  f.hooks.capture = async () => {
    if (++captures === 1) return oldRender;
    if (captures === 2) {
      await rendered.hold();
      return oldRender;
    }
  };
  const command = uuid(),
    pending = f.request({ action: "redo", command });
  await rendered.waiting;
  assert.equal(
    (await f.request({ action: "status", command })).state,
    "preparing",
  );
  assert.equal(await f.read(), shared);
  assert.equal((await f.changes.events()).length, 2);
  rendered.open();
  const redo = await pending;
  assert.equal(redo.state, "saved-unverified", JSON.stringify(redo));
  assert.equal(captures, 3);
  assert.equal(f.restorations.length, 0);
  assert.equal(await f.read(), edited);
  assert.deepEqual(redo.history, { undo: 1, redo: 0 });
  assert.equal((await f.changes.events()).length, 3);
});

test("history rereads a selection retired between selection and capture, then uses guarded restoration", async (t) => {
  const f = await fixture(t, { kind: "shared" });
  await f.edit(24, "page");
  let captures = 0;
  f.hooks.capture = () => {
    if (++captures === 1) {
      f.hooks.selectionMissing = true;
      throw Object.assign(Error(), { reason: "STALE_TARGET" });
    }
  };
  const undo = await f.request({ action: "undo", command: uuid() });
  assert.equal(undo.state, "saved-unverified", JSON.stringify(undo));
  assert.equal(captures, 2);
  assert.equal(f.restorations.length, 1);
  assert.equal(await f.read(), shared);
  assert.deepEqual(undo.history, { undo: 0, redo: 1 });
  assert.equal((await f.changes.events()).length, 2);
});

test("own-render waiting never absorbs changed context, source conflicts or revoked selection intent", async (t) => {
  for (const reason of ["context", "source", "intent", "expired"]) {
    const f = await fixture(t, { kind: "shared" });
    const oldRender = await f.proof();
    await f.edit(24, "page");
    const expected = await f.read();
    let captures = 0;
    f.hooks.capture = async () => {
      captures++;
      if (reason === "source")
        await writeFile(join(f.root, "main.jsx"), expected + "// external\r\n");
      if (reason === "intent") {
        f.hooks.selectionMissing = true;
        f.hooks.restoreRefused = true;
      }
      return reason === "context"
        ? { ...oldRender, activeStates: ["hover"] }
        : oldRender;
    };
    if (reason === "expired") f.hooks.time = Date.now() + 6001;
    const undo = await f.request({ action: "undo", command: uuid() });
    assert.equal(undo.state, "rejected", JSON.stringify(undo));
    assert.equal(captures, 1);
    assert.equal(f.restorations.length, reason === "intent" ? 1 : 0);
    assert.deepEqual(undo.history, { undo: 1, redo: 0 });
    assert.equal(
      await f.read(),
      reason === "source" ? expected + "// external\r\n" : expected,
    );
    assert.equal((await f.changes.events()).length, 1);
  }
});

test("external source conflicts reject commit and history without changing bytes or losing the desired value", async (t) => {
  const f = await fixture(t),
    b = await f.begin();
  await f.request({
    action: "update",
    command: b.command,
    sequence: 1,
    value: 24,
  });
  await writeFile(join(f.root, "main.jsx"), literal + "// external\r\n");
  const rejected = await f.request({
    action: "commit",
    command: b.command,
    sequence: 1,
  });
  assert.equal(rejected.state, "rejected");
  assert.equal(rejected.value, 24);
  assert.equal(await f.read(), literal + "// external\r\n");
  assert.deepEqual(rejected.history, { undo: 0, redo: 0 });
  const other = await fixture(t),
    original = await other.edit(24);
  await writeFile(
    join(other.root, "main.jsx"),
    (await other.read()) + "// external\r\n",
  );
  const conflict = await other.request({ action: "undo", command: uuid() });
  assert.equal(conflict.state, "rejected");
  assert.equal(conflict.error.code, "HISTORY_CONFLICT");
  assert.deepEqual(conflict.history, { undo: 1, redo: 0 });
  assert.equal(
    (await other.request({ action: "status", command: original.command }))
      .state,
    "verified",
  );
});

test("same-value pin/native/source substitutions are refused without writes; reply instances are bound", async (t) => {
  for (const phase of ["update", "finish"]) {
    const f = await fixture(t),
      b = await f.begin();
    if (phase === "update") f.hooks.wrongInstance = true;
    const update = await f.request({
      action: "update",
      command: b.command,
      sequence: 1,
      value: 24,
    });
    if (phase === "update") assert.equal(update.state, "rejected");
    else {
      f.hooks.wrongFinishInstance = true;
      assert.equal(
        (await f.request({ action: "commit", command: b.command, sequence: 1 }))
          .state,
        "rejected",
      );
    }
    assert.equal(await f.read(), literal);
    assert.equal((await f.changes.events()).length, 0);
  }
  const f = await fixture(t);
  f.hooks.proof = {
    activation: { id: "loading", activation: 1, version: "a".repeat(64) },
  };
  await assert.rejects(
    f.request({
      action: "capabilities",
      instance: f.instance,
      property: "padding",
    }),
    (e) => e.fault.code === "UNSUPPORTED",
  );
});

test("save failures classify staged, saved-with-lost-reply and conflicting disk outcomes", async (t) => {
  for (const phase of ["staged", "renamed", "race"]) {
    const f = await fixture(t),
      b = await f.begin();
    await f.request({
      action: "update",
      command: b.command,
      sequence: 1,
      value: 24,
    });
    f.hooks.checkpoint = (point, root) => {
      if (phase === "race" && point === "staged")
        writeFileSync(join(root, "main.jsx"), literal + "// external\r\n");
      if (point === phase) throw Error("simulated interruption");
    };
    const result = await f.request({
      action: "commit",
      command: b.command,
      sequence: 1,
    });
    assert.equal(
      result.state,
      { staged: "rejected", renamed: "verified", race: "uncertain" }[phase],
      JSON.stringify(result),
    );
    assert.equal(
      await f.read(),
      phase === "renamed"
        ? literal.replace("padding:16", "padding:24")
        : phase === "race"
          ? literal + "// external\r\n"
          : literal,
    );
    assert.deepEqual(result.history, {
      undo: phase === "renamed" ? 1 : 0,
      redo: 0,
    });
    assert.deepEqual(
      await f.request({ action: "commit", command: b.command, sequence: 1 }),
      result,
    );
    if (phase === "race")
      await assert.rejects(
        f.request({
          action: "capabilities",
          instance: f.instance,
          property: "padding",
        }),
        (e) => e.fault.code === "RECOVERY_REQUIRED",
      );
  }
});

test("recovered journal replays history and original identity; verifyAgain never writes", async (t) => {
  const f = await fixture(t),
    saved = await f.edit(24);
  await f.restart();
  const history = await f.request({ action: "history" });
  assert.equal(history.latest, saved.command);
  assert.deepEqual(history.history, { undo: 1, redo: 0 });
  assert.equal((await f.request(saved.input)).state, "saved-unverified");
  await assert.rejects(
    f.request({ ...saved.input, capability: uuid() }),
    (e) => e.fault.code === "ID_REUSED",
  );
  assert.equal(
    (await f.request({ action: "verifyAgain", command: saved.command })).state,
    "verified",
  );
  assert.equal((await f.changes.events()).length, 1);
  const undo = { action: "undo", command: uuid() };
  assert.equal((await f.request(undo)).state, "verified");
  await f.restart();
  assert.deepEqual((await f.request({ action: "history" })).history, {
    undo: 0,
    redo: 1,
  });
  assert.equal((await f.request(undo)).state, "saved-unverified");
  assert.equal(
    (await f.request({ action: "redo", command: uuid() })).state,
    "verified",
  );
  assert.equal(await f.read(), literal.replace("padding:16", "padding:24"));
  assert.equal((await f.changes.events()).length, 3);
});

test("journal finalization failure after rename retains uncertainty and blocks a second writer", async (t) => {
  const f = await fixture(t),
    b = await f.begin();
  await f.request({
    action: "update",
    command: b.command,
    sequence: 1,
    value: 24,
  });
  f.hooks.checkpoint = (point) => {
    if (point !== "renamed") return;
    const dir = join(f.state, hash(f.root));
    const pending = JSON.parse(readFileSync(join(dir, "pending.json"), "utf8"));
    mkdirSync(join(dir, pending.change + "-saved.json"));
  };
  const result = await f.request({
    action: "commit",
    command: b.command,
    sequence: 1,
  });
  assert.equal(result.state, "uncertain");
  assert.equal(f.commands.busy(), true);
  assert.equal(await f.commands.mutationBlocked(), true);
  assert.equal(await f.read(), literal.replace("padding:16", "padding:24"));
  assert.deepEqual(result.history, { undo: 0, redo: 0 });
  assert.equal(
    (await f.request({ action: "status", command: b.command })).transaction,
    result.transaction,
  );
  const next = await f.request({ action: "undo", command: uuid() });
  assert.equal(next.state, "rejected");
  assert.equal(next.error.code, "RECOVERY_REQUIRED");
  assert.equal(await f.read(), literal.replace("padding:16", "padding:24"));
});

test("post-save history recording failure keeps the receipt, reports recovery and replays safely after restart", async (t) => {
  const f = await fixture(t),
    b = await f.begin();
  await f.request({
    action: "update",
    command: b.command,
    sequence: 1,
    value: 24,
  });
  const submit = f.changes.submit;
  // The real coordinator durably records a valid command. Simulate an
  // internal history-recording failure only after it has returned that receipt.
  f.changes.submit = async (...args) => {
    const saved = await submit(...args);
    args[3].entry = uuid();
    return saved;
  };
  const result = await f.request({
    action: "commit",
    command: b.command,
    sequence: 1,
  });
  f.changes.submit = submit;
  assert.equal(result.state, "saved-unverified");
  assert.equal(result.receipt.command, b.command);
  assert.equal(result.error.code, "RECOVERY_REQUIRED");
  assert.equal(f.commands.busy(), true);
  assert.equal(await f.commands.mutationBlocked(), true);
  assert.match(result.error.nextAction, /Restart the local host/);
  assert.equal(await f.read(), literal.replace("padding:16", "padding:24"));
  assert.deepEqual(result.history, { undo: 0, redo: 0 });
  assert.equal((await f.request({ action: "history" })).active, b.command);
  assert.equal(
    (await f.request({ action: "verifyAgain", command: b.command })).error.code,
    "RECOVERY_REQUIRED",
  );
  await assert.rejects(
    f.request({
      action: "capabilities",
      instance: f.instance,
      property: "padding",
    }),
    (e) => e.fault.code === "RECOVERY_REQUIRED",
  );
  await f.reopen();
  // The synchronous gate must remain closed before status rebinds this new
  // catalog ID, and the async legacy/MCP gate must reach the same conclusion.
  assert.equal(f.commands.busy(), true);
  assert.equal(await f.commands.mutationBlocked(), true);
  assert.equal(
    (await f.request({ action: "status", command: b.command })).error.code,
    "RECOVERY_REQUIRED",
  );
  await f.restart();
  assert.equal(await f.commands.mutationBlocked(), false);
  const restored = await f.request({ action: "status", command: b.command });
  assert.equal(restored.state, "saved-unverified");
  assert.equal(restored.error, undefined);
  assert.equal(restored.receipt.transaction, result.receipt.transaction);
  assert.deepEqual(restored.history, { undo: 1, redo: 0 });
  assert.equal((await f.changes.events()).length, 1);
});

test("dead-writer pending command journals recover both confirmed persistence and unchanged source", async (t) => {
  for (const outcome of ["saved", "unchanged"]) {
    const f = await fixture(t),
      saved = await f.edit(24);
    const dir = join(f.state, hash(f.root)),
      settled = join(dir, saved.result.receipt.transaction + "-saved.json");
    const pending = join(dir, "pending.json");
    const record = JSON.parse(await readFile(settled, "utf8"));
    record.pid = 2147483647;
    await writeFile(settled, JSON.stringify(record));
    await rename(settled, pending);
    if (outcome === "unchanged")
      await writeFile(join(f.root, "main.jsx"), literal);
    await f.restart(true);
    const result = await f.request({
      action: "status",
      command: saved.command,
    });
    assert.equal(
      result.state,
      outcome === "saved" ? "saved-unverified" : "rejected",
    );
    assert.deepEqual(result.history, {
      undo: outcome === "saved" ? 1 : 0,
      redo: 0,
    });
    assert.deepEqual(await f.request(saved.input), result);
    assert.equal((await f.changes.events()).length, 1);
    assert.equal(
      await f.read(),
      outcome === "saved"
        ? literal.replace("padding:16", "padding:24")
        : literal,
    );
  }
});

test("saved-unverified remains successful, reset during verification preserves the source receipt", async (t) => {
  const f = await fixture(t, { hooks: { verification: "different" } }),
    saved = await f.edit(24);
  assert.equal(saved.result.state, "saved-unverified");
  assert.equal(saved.result.verification, "different");
  f.hooks.verification = "matched";
  assert.equal(
    (await f.request({ action: "verifyAgain", command: saved.command })).state,
    "verified",
  );
  assert.equal((await f.changes.events()).length, 1);
  const second = await f.begin(),
    hold = gate();
  await f.request({
    action: "update",
    command: second.command,
    sequence: 1,
    value: 28,
  });
  f.hooks.verify = () => hold.hold();
  const commit = f.request({
    action: "commit",
    command: second.command,
    sequence: 1,
  });
  await hold.waiting;
  assert.equal(
    (await f.request({ action: "status", command: second.command })).state,
    "verifying",
  );
  const resetting = f.commands.reset();
  f.hooks.live = false;
  hold.open();
  const result = await commit;
  await resetting;
  assert.ok(["verified", "saved-unverified"].includes(result.state));
  assert.equal(result.receipt.command, second.command);
  assert.equal(await f.read(), literal.replace("padding:16", "padding:28"));
  assert.equal(
    (await f.request({ action: "status", command: second.command })).receipt
      .transaction,
    result.receipt.transaction,
  );
});

test("explicit cancel can acknowledge failed cleanup before a new command, without unblocking unknown source", async (t) => {
  const f = await fixture(t),
    b = await f.begin();
  f.hooks.cancelFails = true;
  const failed = await f.request({ action: "cancel", command: b.command });
  assert.equal(failed.state, "rejected");
  assert.equal(failed.error.code, "RESET_FAILED");
  assert.equal(f.commands.busy(), true);
  assert.equal(await f.commands.mutationBlocked(), true);
  await f.commands.reset();
  assert.equal(f.commands.busy(), true);
  await assert.rejects(
    f.request({
      action: "capabilities",
      instance: f.instance,
      property: "padding",
    }),
    (e) => e.fault.code === "RESET_FAILED",
  );
  f.hooks.cancelFails = false;
  assert.equal(
    (await f.request({ action: "cancel", command: b.command })).state,
    "unchanged",
  );
  assert.equal(f.commands.busy(), false);
  assert.equal(await f.commands.mutationBlocked(), false);
  await f.begin();
});

test("mutation recovery gates follow the selected workspace across catalogs and leave other projects available", async (t) => {
  const f = await fixture(t),
    original = f.id;
  f.select(undefined);
  assert.equal(f.commands.busy(), false);
  assert.equal(await f.commands.mutationBlocked(), false);
  f.select(original);
  assert.equal(await f.commands.mutationBlocked(), false);
  const b = await f.begin();
  f.hooks.cancelFails = true;
  assert.equal(
    (await f.request({ action: "cancel", command: b.command })).error.code,
    "RESET_FAILED",
  );
  assert.equal(f.commands.busy(), true);
  const other = await f.otherProject();
  f.select(other);
  assert.equal(f.commands.busy(), false);
  assert.equal(await f.commands.mutationBlocked(), false);
  assert.deepEqual(await f.request({ action: "history" }), {
    state: "history",
    history: { undo: 0, redo: 0 },
  });
  f.select(original);
  assert.equal(f.commands.busy(), true);
  await f.reopen();
  assert.notEqual(f.id, original);
  assert.equal(f.commands.busy(), true);
  assert.equal(await f.commands.mutationBlocked(), true);
  assert.equal(
    (await f.request({ action: "status", command: b.command })).error.code,
    "RESET_FAILED",
  );
  assert.equal((await f.request({ action: "history" })).active, b.command);
  f.hooks.cancelFails = false;
  assert.equal(
    (await f.request({ action: "cancel", command: b.command })).state,
    "unchanged",
  );
  assert.equal(f.commands.busy(), false);
  assert.equal(await f.commands.mutationBlocked(), false);
  await f.commands.close();
  assert.equal(f.commands.busy(), true);
  assert.equal(await f.commands.mutationBlocked(), true);
  assert.equal(await f.read(), literal);
});

test("simultaneous duplicate commit shares one write and cancel during pending begin/update clears late work", async (t) => {
  const f = await fixture(t),
    b = await f.begin(),
    waiting = gate();
  await f.request({
    action: "update",
    command: b.command,
    sequence: 1,
    value: 24,
  });
  f.hooks.verify = () => waiting.hold();
  const input = { action: "commit", command: b.command, sequence: 1 };
  const first = f.request(input);
  await waiting.waiting;
  const second = f.request(input);
  assert.equal((await f.changes.events()).length, 1);
  waiting.open();
  assert.deepEqual(await first, await second);
  assert.equal((await f.changes.events()).length, 1);

  for (const action of ["begin", "update"]) {
    const other = await fixture(t),
      hold = gate();
    const ready = await other.request({
      action: "capabilities",
      instance: other.instance,
      property: "padding",
    });
    const begin = {
      action: "begin",
      command: uuid(),
      capability: ready.capability,
      scope: ready.scopes[0],
    };
    if (action === "update") await other.request(begin);
    other.hooks.preview = (payload) =>
      payload.action === action ? hold.hold() : undefined;
    const pending = other.request(
      action === "begin"
        ? begin
        : { action: "update", command: begin.command, sequence: 1, value: 24 },
    );
    await hold.waiting;
    const cancelling = other.request({
      action: "cancel",
      command: begin.command,
    });
    hold.open();
    assert.equal((await pending).state, "unchanged");
    assert.equal((await cancelling).state, "unchanged");
    assert.equal(other.draft, undefined);
    assert.equal(await other.read(), literal);
    assert.equal((await other.changes.events()).length, 0);
    assert.equal(
      (await other.request({ action: "status", command: begin.command }))
        .reason,
      "cancel",
    );
  }
});

test("forged, expired, wrong-scope, cross-session and cross-project capabilities never write", async (t) => {
  const f = await fixture(t, { hooks: { time: 1000 } });
  const forged = await f.request({
    action: "begin",
    command: uuid(),
    capability: uuid(),
    scope: "instance",
  });
  assert.equal(forged.state, "rejected");
  assert.equal(
    (await f.request({ action: "status", command: forged.command })).state,
    "rejected",
  );
  const get = () =>
    f.request({
      action: "capabilities",
      instance: f.instance,
      property: "padding",
    });
  const expired = await get();
  f.hooks.time = expired.expires;
  assert.equal(
    (
      await f.request({
        action: "begin",
        command: uuid(),
        capability: expired.capability,
        scope: "instance",
      })
    ).state,
    "rejected",
  );
  const wrongScope = await get();
  assert.equal(
    (
      await f.request({
        action: "begin",
        command: uuid(),
        capability: wrongScope.capability,
        scope: "page",
      })
    ).state,
    "rejected",
  );
  const crossSession = await get(),
    command = uuid();
  const denied = await f.commands.request("other-session", {
    action: "begin",
    command,
    capability: crossSession.capability,
    scope: "instance",
  });
  assert.equal(denied.state, "rejected");
  const crossProject = await get(),
    before = f.id,
    other = await f.otherProject();
  f.select(other);
  const rejected = await f.request({
    action: "begin",
    command: uuid(),
    capability: crossProject.capability,
    scope: "instance",
  });
  assert.equal(rejected.state, "rejected");
  await assert.rejects(
    f.request({ action: "status", command }),
    (e) => e.fault?.code === "STALE_TARGET",
  );
  f.select(before);
  assert.equal(await f.read(), literal);
  assert.equal((await f.changes.events()).length, 0);
  const b = await f.begin();
  await f.request({
    action: "update",
    command: b.command,
    sequence: 3,
    value: 24,
  });
  await assert.rejects(
    f.request({ action: "update", command: b.command, sequence: 2, value: 25 }),
    (e) => e.fault.code === "STALE_TARGET",
  );
  assert.equal(
    (await f.request({ action: "status", command: b.command })).sequence,
    3,
  );
});

test("multi-entry history keeps redo through refusals and clears it only after a successful new edit", async (t) => {
  const f = await fixture(t);
  await f.edit(24);
  await f.edit(32);
  assert.deepEqual(
    (await f.request({ action: "undo", command: uuid() })).history,
    { undo: 1, redo: 1 },
  );
  assert.deepEqual(
    (await f.request({ action: "undo", command: uuid() })).history,
    { undo: 0, redo: 2 },
  );
  assert.equal(await f.read(), literal);
  assert.deepEqual(
    (await f.request({ action: "redo", command: uuid() })).history,
    { undo: 1, redo: 1 },
  );
  const b = await f.begin();
  await f.request({
    action: "update",
    command: b.command,
    sequence: 1,
    value: 28,
  });
  f.hooks.report = {
    assessment: {
      issues: ["overflow-x"],
      moved: 0,
      measured: 28,
      measurement: "simulated",
      appliedCss: "28px",
    },
  };
  const rejected = await f.request({
    action: "commit",
    command: b.command,
    sequence: 1,
  });
  assert.equal(rejected.state, "rejected");
  assert.equal(rejected.error.code, "UNSAFE_LAYOUT");
  assert.deepEqual(rejected.history, { undo: 1, redo: 1 });
  assert.equal(await f.read(), literal.replace("padding:16", "padding:24"));
  delete f.hooks.report;
  const saved = await f.edit(28);
  assert.deepEqual(saved.result.history, { undo: 2, redo: 0 });
  const empty = await f.request({ action: "redo", command: uuid() });
  assert.equal(empty.error.code, "HISTORY_EMPTY");
  assert.equal(await f.read(), literal.replace("padding:16", "padding:28"));
});

test("fresh registry recovery and same-host catalog reopen rebind opaque IDs and require fresh render verification", async (t) => {
  const f = await fixture(t),
    saved = await f.edit(24),
    old = saved.result.receipt;
  await f.restart(true);
  const recovered = await f.request({
    action: "status",
    command: saved.command,
  });
  assert.equal(recovered.state, "saved-unverified");
  assert.equal(recovered.receipt.transaction, old.transaction);
  assert.notEqual(recovered.receipt.project, old.project);
  assert.notEqual(recovered.receipt.after.file, old.after.file);
  assert.equal(
    (await f.request({ action: "verifyAgain", command: saved.command })).state,
    "verified",
  );
  assert.equal(
    (await f.request({ action: "undo", command: uuid() })).state,
    "verified",
  );
  assert.equal(await f.read(), literal);
  assert.equal(
    (await f.request({ action: "redo", command: uuid() })).state,
    "verified",
  );
  const before = await f.request({ action: "status", command: saved.command });
  await f.reopen();
  const rebound = await f.request({ action: "status", command: saved.command });
  assert.equal(rebound.state, "saved-unverified");
  assert.notEqual(rebound.receipt.project, before.receipt.project);
  assert.notEqual(rebound.receipt.after.file, before.receipt.after.file);
  assert.equal(
    (await f.request({ action: "verifyAgain", command: saved.command })).state,
    "verified",
  );
  f.hooks.session = "new-runtime";
  assert.equal(
    (await f.request({ action: "status", command: saved.command })).state,
    "saved-unverified",
  );
  assert.equal(
    (await f.request({ action: "verifyAgain", command: saved.command })).state,
    "verified",
  );
});

test("malformed journal metadata and pending third revisions fail closed after restart", async (t) => {
  const f = await fixture(t),
    saved = await f.edit(24);
  const log = join(
    f.state,
    hash(f.root),
    saved.result.receipt.transaction + "-saved.json",
  );
  const record = JSON.parse(await readFile(log, "utf8"));
  record.liveCommand.binding.owner = "../escape.jsx";
  await writeFile(log, JSON.stringify(record));
  await f.restart(true);
  assert.equal(await f.commands.mutationBlocked(), true);
  assert.equal(f.commands.busy(), true);
  await assert.rejects(
    f.request({ action: "history" }),
    (e) => e.reason === "RECOVERY_REQUIRED",
  );
  assert.equal(await f.read(), literal.replace("padding:16", "padding:24"));

  const other = await fixture(t),
    b = await other.begin();
  await other.request({
    action: "update",
    command: b.command,
    sequence: 1,
    value: 24,
  });
  other.hooks.checkpoint = (point, root) => {
    if (point === "staged")
      writeFileSync(join(root, "main.jsx"), literal + "// unrelated edit\r\n");
  };
  assert.equal(
    (await other.request({ action: "commit", command: b.command, sequence: 1 }))
      .state,
    "uncertain",
  );
  const pending = join(other.state, hash(other.root), "pending.json");
  const interrupted = JSON.parse(await readFile(pending, "utf8"));
  interrupted.pid = 2147483647;
  await writeFile(pending, JSON.stringify(interrupted));
  await other.restart(true);
  assert.equal(await other.commands.mutationBlocked(), true);
  assert.equal(other.commands.busy(), true);
  assert.equal((await other.request({ action: "history" })).active, b.command);
  const unknown = await other.request({ action: "status", command: b.command });
  assert.equal(unknown.state, "uncertain");
  assert.equal(
    (await other.request({ action: "cancel", command: b.command })).state,
    "uncertain",
  );
  await assert.rejects(
    other.request({
      action: "capabilities",
      instance: other.instance,
      property: "padding",
    }),
    (e) => e.fault.code === "RECOVERY_REQUIRED",
  );
  assert.equal(await other.read(), literal + "// unrelated edit\r\n");
});

test("protocol refuses unbound receipts, impossible verification and client-provided source authority", () => {
  const command = uuid(),
    file = uuid(),
    receipt = {
      project: uuid(),
      command,
      transaction: uuid(),
      intent: "edit",
      before: { file, revision: "a".repeat(64) },
      after: { file, revision: "b".repeat(64) },
    };
  const result = {
    state: "saved-unverified",
    command,
    receipt,
    verification: "unverified",
    history: { undo: 1, redo: 0 },
  };
  assert.equal(commandResultSchema.safeParse(result).success, true);
  for (const bad of [
    { ...result, receipt: { ...receipt, command: uuid() } },
    {
      ...result,
      receipt: { ...receipt, after: { ...receipt.after, file: uuid() } },
    },
    { ...result, state: "verified" },
    { ...result, verification: "matched" },
  ])
    assert.equal(commandResultSchema.safeParse(bad).success, false);
  for (const input of [
    { action: "update", command, sequence: 1, value: 24, path: "main.jsx" },
    { action: "commit", command, sequence: 1, proof: {} },
    { action: "update", command, sequence: 1, value: 1.5 },
  ])
    assert.equal(commandRequestSchema.safeParse(input).success, false);
});

test("history waits for the expected saved module but never retries revoked intent", async (t) => {
  const f = await fixture(t, { kind: "shared" });
  await f.edit(24, "page");
  f.hooks.selectionMissing = true;
  let restores = 0;
  f.hooks.restoreHistory = (query, proof) => {
    if (++restores === 1)
      throw Object.assign(Error(), { reason: "STALE_REVISION" });
    return proof;
  };
  const undone = await f.request({ action: "undo", command: uuid() });
  assert.equal(undone.state, "saved-unverified", JSON.stringify(undone));
  assert.equal(restores, 2);
  assert.equal(await f.read(), shared);
  assert.deepEqual(undone.history, { undo: 0, redo: 1 });
  assert.equal((await f.changes.events()).length, 2);
  f.hooks.restoreHistory = () => {
    throw Object.assign(Error(), { reason: "STALE_TARGET" });
  };
  const refused = await f.request({ action: "redo", command: uuid() });
  assert.equal(refused.state, "rejected", JSON.stringify(refused));
  assert.equal(refused.error.code, "STALE_TARGET");
  assert.equal(await f.read(), shared);
  assert.deepEqual(refused.history, { undo: 0, redo: 1 });
  assert.equal((await f.changes.events()).length, 2);
});


test("a source-watch reset after durable save rechecks the same receipt without writing again", async t => {
  const {inspectionChannel} = await import("../runtime/inspection-channel.mjs");
  const channel = inspectionChannel();
  t.after(channel.reset);
  const f = await fixture(t);
  let reads = 0, checkBefore;
  f.hooks.verify = async check => {
    if (++reads === 1) {
      checkBefore = structuredClone(check);
      const pending = channel.ask("session","command_verify",undefined,undefined,undefined,undefined,undefined,check);
      channel.reset(true);
      await pending;
    } else assert.deepEqual(check, checkBefore);
  };
  const saved = await f.edit(24);
  assert.equal(saved.result.state,"verified",JSON.stringify(saved.result));
  assert.equal(saved.result.verification,"matched");
  assert.equal(reads,2);
  assert.equal(await f.read(),literal.replace("padding:16","padding:24"));
  assert.equal((await f.changes.events()).length,1);
  assert.deepEqual(saved.result.history,{undo:1,redo:0});
});

test("a genuinely lost verification reply or hard stale-target refusal remains unverified and does not replay persistence", async t => {
  for (const reason of ["BRIDGE_UNAVAILABLE","STALE_TARGET","RESET_FAILED"]) {
    const f = await fixture(t);
    let reads = 0;
    f.hooks.verify = () => {
      reads++;
      throw Object.assign(Error(reason), {reason});
    };
    const saved = await f.edit(24);
    assert.equal(saved.result.state,"saved-unverified");
    assert.equal(saved.result.verification,"unverified");
    assert.equal(reads,1);
    assert.equal(await f.read(),literal.replace("padding:16","padding:24"));
    assert.equal((await f.changes.events()).length,1);
  }
});

test("confirmed owned preview retirement clears only an unsaved draft from that session",async t=>{
 const f=await fixture(t), b=await f.begin();
 f.hooks.cancelFails=true;
 const rejected=await f.request({action:"cancel",command:b.command});
 assert.equal(rejected.error.code,"RESET_FAILED");
 f.commands.retireOwnedPreview("different-session");
 assert.equal(f.commands.busy(),true);
 assert.equal((await f.request({action:"status",command:b.command})).error.code,"RESET_FAILED");
 f.commands.retireOwnedPreview("session");
 assert.equal(f.commands.busy(),false);
 assert.equal((await f.request({action:"status",command:b.command})).state,"unchanged");
 assert.equal(await f.read(),literal);
 assert.equal((await f.changes.events()).length,0);
});
test("owned preview retirement never clears an uncertain durable source outcome",async t=>{
 const f=await fixture(t),b=await f.begin();
 await f.request({action:"update",command:b.command,sequence:1,value:24});
 f.hooks.checkpoint=(point,root)=>{
   if(point==="staged")writeFileSync(join(root,"main.jsx"),literal+"// outside change");
 };
 const uncertain=await f.request({action:"commit",command:b.command,sequence:1});
 assert.equal(uncertain.state,"uncertain");
 f.commands.retireOwnedPreview("session");
 assert.equal(f.commands.busy(),true);
 assert.equal((await f.request({action:"status",command:b.command})).state,"uncertain");
 assert.equal(await f.read(),literal+"// outside change");
});

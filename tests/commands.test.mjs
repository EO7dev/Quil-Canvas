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
      scripts: { dev: options.next ? "next dev" : "vite" },
      packageManager: "npm@11",
      dependencies: { ...(options.next ? { next: "16" } : { vite: "*" }), react: "*", "react-dom": "*" },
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
  async function proof(property) {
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
          : Number((text.match(/padding:16===16\?(\d+):/) ?? text.match(/padding\s*:\s*(\d+)/))[1]);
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
      ...(options.multi&&property==="width"?{property,current:(hooks.width??200)+"px",specified:(hooks.width??200)+"px"}:{}),
      ...hooks.proof,
    };
  }
  async function inspect(session, selectedInstance, query) {
    if (hooks.inspect) await hooks.inspect(query);
    const p = await proof(query.property),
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
      ...(options.multi&&query.property==="width"?{
        constraints:[{property:"width",min:0,max:1000,measured:200,basis:"bounded",issues:[]}],
        proposal:{property:"width",value:query.value,strategy:"fixed"}
      }:{}),
      ...hooks.report,
    };
    return {
      proof: p,
      report,
      snapshot: "stable-layout",
      controls: {route:"/",index:0,peers:[],targetBox:[0,0,200,50]},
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
    async capture(session,id,property) {
      if (hooks.capture) {
        const captured = await hooks.capture();
        if (captured !== undefined) return captured;
      }
      return proof(property);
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
    if (phase === "update") {
      assert.equal(update.state, "rejected");
      assert.equal(update.value, 24);
      assert.equal((await f.request({action:"status", command:b.command})).value,24);
    }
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
  for (const outcome of ["saved", "unchanged", "restored"]) {
    const f = await fixture(t);
    let saved;
    if(outcome==="unchanged"){
      // Abort before staging. This is positive evidence the
      // original was never replaced, unlike rewriting it after a save.
      const b=await f.begin();
      await f.request({action:"update",command:b.command,sequence:1,value:24});
      f.hooks.checkpoint=phase=>{if(phase==="journaled")throw Error("abort")};
      const result=await f.request({action:"commit",command:b.command,sequence:1});
      assert.equal(result.state,"rejected");
      saved={...b,result};
    }else saved=await f.edit(24);
    const dir = join(f.state, hash(f.root)),
      settled = join(dir, (await f.changes.events())[0].change + (outcome==="unchanged"?"-unchanged.json":"-saved.json"));
    const pending = join(dir, "pending.json");
    const record = JSON.parse(await readFile(settled, "utf8"));
    record.pid = 2147483647;
    await writeFile(settled, JSON.stringify(record));
    await rename(settled, pending);
    if (outcome === "restored")
      await writeFile(join(f.root, "main.jsx"), literal);
    await f.restart(true);
    const result = await f.request({
      action: "status",
      command: saved.command,
    });
    assert.equal(
      result.state,
      outcome === "saved" ? "saved-unverified" : outcome==="restored"?"uncertain":"rejected",
    );
    if(outcome==="restored"){
      assert.equal(result.error.code,"RECOVERY_REQUIRED");
      assert.equal(await f.commands.mutationBlocked(),true);
      assert.equal((await f.changes.events())[0].outcome,"uncertain");
    }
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


test("a slow Next rebuild can verify the original receipt beyond the Vite polling budget", async (t) => {
  const f = await fixture(t, { next: true });
  f.hooks.verify = () => {
    f.hooks.verification = f.saved.length <= 24 ? "waiting" : "matched";
  };
  const { result } = await f.edit(24);
  assert.equal(result.state, "verified", JSON.stringify(result));
  assert.equal(f.saved.length, 25);
  for (const check of f.saved) assert.deepEqual(check, f.saved[0]);
  assert.equal((await f.changes.events()).length, 1);
  assert.deepEqual(result.history, { undo: 1, redo: 0 });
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

import { hybridSession } from "../runtime/hybrid.mjs";

async function hybridFixture(t, options = {}) {
  const source = literal.replace("padding:16", "padding:16 + 0");
  const f = await fixture(t, { source, ...options });
  const h = hybridSession({
    check: f.commands.hybridCheck,
    sample: f.commands.hybridSample,
    verifyReviewed: (...args)=>f.commands.verifyReviewed(...args),
    persistReviewed: (...args)=>f.commands.persistReviewed(...args),
    now: () => f.hooks.time ?? 0,
    valid: (session) => session === "session" && f.hooks.live,
  });
  h.pair(true);
  const studio = (input) => h.studio("session", input);
  const prepare = (value = 20) =>
    studio({
      action: "prepare",
      instance: f.instance,
      scope: "instance",
      intents: [{ property: "padding", value }],
    });
  return { f, h, studio, prepare };
}
test("hybrid native fast path and local sample leave source and history untouched", async (t) => {
  const { f, prepare, studio, h } = await hybridFixture(t, { source: literal });
  const { draft, version, phase } = await prepare();
  assert.equal(phase, "native");
  await assert.rejects(
    studio({ action: "share", draft, version, consent: true }),
    /STALE_TARGET/,
  );
  assert.deepEqual(
    await studio({ action: "preview", draft, version, property: "padding" }),
    { phase: "sampled" },
  );
  assert.equal(f.draft, undefined);
  assert.equal(f.commands.busy(), false);
  assert.equal(await f.read(), literal);
  assert.equal(f.saved.length, 0);
  assert.equal((await h.agent("take_draft", {})).available, false);
  await assert.rejects(
    studio({ action: "review", draft, version }),
    /STALE_TARGET/,
  );
});
test("hybrid unknown arithmetic cannot become a proposal or hide a failed reset", async (t) => {
  const { f, studio, prepare } = await hybridFixture(t);
  const { draft, version, phase } = await prepare();
  assert.equal(phase, "external-review");
  f.hooks.cancelFails = true;
  f.hooks.preview = (payload) => {
    if (payload.action === "finish") throw Error("missing acknowledgement");
  };
  await assert.rejects(
    studio({ action: "preview", draft, version, property: "padding" }),
    /RESET_FAILED/,
  );
  assert.ok(f.commands.busy());
  assert.equal(f.saved.length, 0);
});
test("hybrid rechecks dependencies and scope on the actual indexed project", async (t) => {
  const { f, studio, prepare } = await hybridFixture(t, { source: literal });
  await assert.rejects(
    studio({
      action: "prepare",
      instance: f.instance,
      scope: "page",
      intents: [{ property: "padding", value: 20 }],
    }),
    /SCOPE_REQUIRED/,
  );
  const { draft, version } = await prepare();
  await writeFile(join(f.root, "main.jsx"), literal + "// outside");
  await assert.rejects(studio({ action: "review", draft, version }));
  assert.equal(await f.read(), literal + "// outside");
});
test("hybrid refuses invalid state, identity, motion uncertainty and unsafe simulation before sharing", async (t) => {
  const { f, h, prepare } = await hybridFixture(t);
  for (const proof of [
    { activation: { id: "empty", version: "0".repeat(64), activation: 1 } },
    { count: 2 },
    { instance: uuid() },
    { property: "width" },
    { siblings: 2 },
  ]) {
    f.hooks.proof = proof;
    await assert.rejects(prepare());
  }
  f.hooks.proof = {};
  for (const report of [
    { confidence: "unstable" },
    { identity: "uncertain" },
    { assessment: null },
    {
      assessment: {
        measurement: "simulated",
        measured: 20,
        issues: ["overflow-x"],
        moved: 0,
        appliedCss: "20px",
      },
    },
  ]) {
    f.hooks.report = report;
    await assert.rejects(prepare());
  }
  assert.equal((await h.agent("take_draft", {})).available, false);
  assert.equal(f.saved.length, 0);
});

test("hybrid pins a ternary leaf to the selected JSX site and refuses changes to the other branch", async (t) => {
  const source = literal.replace("padding:16", "padding:16===16?16:8");
  const { f, h, studio, prepare } = await hybridFixture(t, { source });
  for (const attack of ["branch", "extra", "injection", "property", "valid"]) {
    const { draft, version, phase } = await prepare();
    assert.equal(phase, "prepared");
    const share = { action: "share", draft, version, consent: true };
    await assert.rejects(studio({ ...share, consent: false }), /INVALID_INPUT/);
    assert.deepEqual(await h.agent("take_draft", {}), { available: false });
    await studio(share);
    const task = await h.agent("take_draft", {});
    const slot = task.intents[0].slots[0];
    assert.equal(slot.start, source.indexOf("?16") + 1);
    assert.equal(JSON.stringify(task).includes("café"), false);
    const edit = { property: "padding", ...slot, replacement: "20" };
    const send = (edits) =>
      h.agent("propose_draft", { request: task.request, version, edits });
    if (attack === "branch")
      await assert.rejects(
        send([{ ...edit, start: source.indexOf(":8") + 1, expected: "8" }]),
        /INVALID_PATCH/,
      );
    if (attack === "extra")
      await assert.rejects(send([edit, edit]), /INCOMPLETE/);
    if (attack === "injection")
      await assert.rejects(
        send([{ ...edit, replacement: "20,onClick:run" }]),
        /INVALID_PATCH/,
      );
    if (attack === "property")
      await assert.rejects(
        send([{ ...edit, property: "width" }]),
        /INVALID_PATCH/,
      );
    if (attack === "valid") {
      assert.deepEqual(await send([edit]), { status: "review-only" });
      assert.equal(
        (await studio({ action: "review", draft, version })).spans[0]
          .replacement,
        "20",
      );
    }
    await assert.rejects(send([edit]), /STALE_TARGET/);
    assert.equal(await f.read(), source);
    assert.equal(f.saved.length, 0);
  }
});
test("hybrid plan is inert and cannot promote a proposal or change scenario", async (t) => {
  const { f, h, studio, prepare } = await hybridFixture(t);
  const { draft, version } = await prepare();
  await studio({
    action: "plan",
    kind: "empty",
    draft,
    version,
    consent: true,
  });
  const task = await h.agent("take_draft", {});
  assert.equal(task.kind, "empty");
  assert.ok(!task.intents[0].slots);
  const reply = {
    request: task.request,
    version,
    kind: "empty",
    steps: ["Prepare a synthetic empty list."],
  };
  await assert.rejects(
    h.agent("suggest_plan", { ...reply, steps: ["bad\u202e"] }),
    /INVALID_INPUT/,
  );
  await assert.rejects(
    h.agent("suggest_plan", { ...reply, path: "../override" }),
    /INVALID_INPUT/,
  );
  assert.deepEqual(await h.agent("suggest_plan", reply), {
    status: "review-only",
  });
  assert.deepEqual(
    (await studio({ action: "review", draft, version })).steps,
    reply.steps,
  );
  assert.equal(f.saved.length, 0);
});
test("hybrid revokes consent on expiry, disconnect, selection change, discard or stale request", async (t) => {
  const { f, h, studio, prepare } = await hybridFixture(t);
  for (const action of [
    "expiry",
    "disconnect",
    "selection",
    "discard",
    "fresh",
  ]) {
    h.pair(true);
    f.hooks.proof = {};
    f.hooks.time = 0;
    const { draft, version } = await prepare();
    await studio({
      action: "plan",
      kind: "loading",
      draft,
      version,
      consent: true,
    });
    const task = await h.agent("take_draft", {});
    assert.equal((await h.agent("take_draft", {})).available, false);
    if (action === "expiry") f.hooks.time = task.expires;
    if (action === "disconnect") {
      h.pair(false);
      h.pair(true);
    }
    if (action === "selection") f.hooks.proof = { epoch: 2 };
    if (action === "discard") await studio({ action: "discard", draft });
    if (action === "fresh") await prepare(30);
    await assert.rejects(
      h.agent("suggest_plan", {
        request: task.request,
        version,
        kind: "loading",
        steps: ["Use a local fixture."],
      }),
      /STALE_TARGET/,
    );
  }
  assert.equal(f.saved.length, 0);
});
test("hybrid rejects duplicate properties, shorthand collisions, dynamic values and oversize groups", async (t) => {
  const { studio, f } = await hybridFixture(t);
  const i = { property: "padding", value: 22 };
  for (const intents of [
    [i, i],
    [i, { property: "padding-left", value: 8 }],
    [{ property: "opacity", value: "url(test)" }],
    [{ property: "width", value: -1 }],
    [{ property: "text", value: "private" }],
    Array(7).fill(i),
  ]) {
    await assert.rejects(
      studio({
        action: "prepare",
        scope: "instance",
        instance: f.instance,
        intents,
      }),
      /OVERLAP|INVALID_INPUT/,
    );
  }
});

test("protected baseline changes revoke a plan, even on the same route and node", async (t) => {
  const { h, f, studio } = await hybridFixture(t, { source: literal });
  const { draft, version, intents } = await studio({
    action: "prepare",
    instance: f.instance,
    scope: "instance",
    intents: [{ property: "padding", protect: true }],
  });
  assert.equal(intents[0].route, "protected");
  assert.equal(intents[0].value, 16);
  await assert.rejects(
    studio({ action: "preview", draft, version, property: "padding" }),
    /STALE_TARGET/,
  );
  await studio({
    action: "plan",
    draft,
    version,
    consent: true,
    kind: "error",
  });
  const task = await h.agent("take_draft", {});
  assert.deepEqual(task.protectedValues, [{ property: "padding", value: 16 }]);
  assert.deepEqual(task.intents, []);
  f.hooks.proof = { current: "24px", specified: "24px" };
  await assert.rejects(
    h.agent("suggest_plan", {
      kind: "error",
      version,
      request: task.request,
      steps: ["Use an offline case"],
    }),
    /STALE_TARGET/,
  );
  assert.equal(f.saved.length, 0);
});

test("discard overtakes an in-flight context request without exposing the task", async (t) => {
  const { h, f, studio, prepare } = await hybridFixture(t);
  const { draft, version } = await prepare();
  await studio({
    action: "plan",
    draft,
    version,
    consent: true,
    kind: "style",
  });
  const paused = gate();
  f.hooks.inspect = () => paused.hold();
  const read = h.agent("take_draft", {});
  await paused.waiting;
  await studio({ action: "discard", draft });
  paused.open();
  await assert.rejects(read, /STALE_TARGET/);
  assert.equal((await h.agent("take_draft", {})).available, false);
});

test("M08 a matching render cannot conceal changed dependencies after save", async t => {
  const f = await fixture(t);
  f.hooks.verify = async () => writeFile(join(f.root,"app.css"),"body{margin:42px}");
  const {result,command}=await f.edit(26);
  assert.equal(result.state,"saved-unverified");
  assert.equal(result.error.code,"VERIFY_FAILED");
  assert.match(result.error.nextAction,/verif/i);
  assert.equal(await f.read(),literal.replace("padding:16","padding:26"));
  assert.deepEqual(result.history,{undo:1,redo:0});
  delete f.hooks.verify;
  await writeFile(join(f.root,"app.css"),"body{margin:0}\n");
  assert.equal((await f.registry.port.rescan(f.id)).ok,true);
  const retry=await f.request({action:"verifyAgain",command});
  assert.equal(retry.state,"verified");
  assert.deepEqual(retry.receipt,result.receipt);
  assert.equal((await f.changes.events()).length,1);
});

test("M08 exact diff review grants a private, revocable static-branch ticket only",async t=>{
  for (const predicate of ["1===1","1===0","700<window.innerWidth"]) {
    const source=literal.replace("padding:16","padding:"+predicate+"?16:8");
    const {f,h,studio,prepare}=await hybridFixture(t,{source});
    // The fixture derives padding from a numeric source. Supply the actual
    // observed CSS here, including a misleading match for the false branch.
    f.hooks.proof={current:"16px",specified:"16px"};
    const {draft,version}=await prepare();
    await studio({action:"share",draft,version,consent:true});
    const task=await h.agent("take_draft",{});
    const edit={property:"padding",...task.intents[0].slots[0],replacement:"24"};
    await assert.rejects(h.agent("propose_draft",{request:task.request,version,edits:[edit]}),/INVALID_PATCH/);
    const next=await prepare();
    const ref={draft:next.draft,version:next.version};
    await studio({...ref,action:"share",consent:true});
    const req=await h.agent("take_draft",{});
    await h.agent("propose_draft",{request:req.request,version:ref.version,edits:[{...edit,replacement:"20"}]});
    const review=await studio({...ref,action:"review"});
    if(predicate==="1===1"){
      assert.match(review.digest,/^[a-f0-9]{64}$/);
      const approval={...ref,action:"approve",digest:review.digest};
      await assert.rejects(studio({...approval,digest:"0".repeat(64)}),/INVALID_PATCH/);
      const approved=await studio(approval);
      assert.equal(approved.phase,"validated");
      assert.equal("ticket" in approved,false);
      await assert.rejects(studio(approval),/STALE_TARGET/);
      h.pair(false);
      await assert.rejects(studio({...ref,action:"review"}),/STALE_TARGET/);
    } else assert.equal(review.digest,undefined);
    assert.equal(await f.read(),source);
    assert.equal((await f.changes.events()).length,0);
  }
});

test("M08 native draft grants expire, refuse changed dependencies and consume once before handoff",async t=>{
  for(const fault of ["expired","changed","valid"]){
    const {f,prepare,h,studio}=await hybridFixture(t,{source:literal});
    const {draft,version,digest}=await prepare();
    assert.ok(digest);
    const transaction=uuid();
    const consume=()=>h.consumeValidated("session",draft,version,transaction);
    await assert.rejects(consume(),/STALE_TARGET/);
    assert.equal((await studio({action:"approve",draft,version,digest})).phase,"validated");
    if(fault==="expired") f.hooks.time=30001;
    if(fault==="changed")await writeFile(join(f.root,"app.css"),"body{margin:30px}");
    if(fault==="valid"){
      const handoff=await consume();
      const {plan}=handoff;
      assert.equal(plan.after,literal.replace("padding:16","padding:20"));
      const receipt={project:f.id,transaction,command:draft,intent:"edit",
        before:{file:plan.file,revision:hash(literal)},after:{file:plan.file,revision:hash(plan.after)}};
      const mismatch=await handoff.verify({...receipt,transaction:uuid()});
      assert.deepEqual(mismatch.failed,["receipt-or-coverage"]);
      assert.equal(f.saved.length,0);
      f.hooks.verification="checked";
      const missingWrite=await handoff.verify(receipt);
      assert.equal(missingWrite.state,"saved-unverified");
      assert.deepEqual(missingWrite.failed,["source-or-session"]);
      assert.equal(f.saved[0].site,marker({file:"main.jsx",text:plan.after,revision:hash(plan.after)},plan.after.indexOf("<article")));
    }else await assert.rejects(consume(),e=>["STALE_TARGET","STALE_REVISION"].includes(e.reason??e.fault?.code));
    await assert.rejects(consume(),/STALE_TARGET/);
    assert.equal(await f.read(),literal);
    assert.equal((await f.changes.events()).length,0);
  }
});

async function approved09(t,assisted=true){
  const source=assisted?literal.replace("padding:16","padding:16===16?16:8"):literal;
  const {f,h,prepare,studio}=await hybridFixture(t,{source});
  const {draft,version}=await prepare(22);
  const ref={draft,version};
  if(assisted){
    await studio({...ref,action:"share",consent:true});
    const task=await h.agent("take_draft",{});
    await h.agent("propose_draft",{request:task.request,version,edits:[
      {property:"padding",...task.intents[0].slots[0],replacement:"22"},
    ]});
  }
  const review=await studio({...ref,action:"review"});
  assert.ok(review.digest);
  assert.equal((await studio({...ref,action:"approve",digest:review.digest})).phase,"validated");
  return {f,h,ref,source,studio,digest:review.digest,save:()=>h.persist("session",ref)};
}
test("M09 assisted and native grants share one reservation and one durable outcome across duplicate delivery and restart",async t=>{
  for(const assisted of [true,false]){
    const {f,h,ref,source,studio,save}=await approved09(t,assisted);
    await assert.rejects(studio({...ref,action:"apply"}),/INVALID_INPUT/);
    await assert.rejects(h.persist("session",{...ref,path:"elsewhere.jsx"}),/INVALID_INPUT/);
    await assert.rejects(h.persist("session",{...ref,version:uuid()}),/STALE_TARGET/);
    const block=f.changes.begin("main.jsx",hash(source));
    await assert.rejects(save(),/BUSY/);
    f.changes.cancel(block.change);
    let replaced=0;
    f.hooks.checkpoint=phase=>{if(phase==="renamed")replaced++};
    f.hooks.verification="checked";
    const [first,second]=await Promise.all([save(),save()]);
    assert.equal(first.state,"verified",JSON.stringify(first));
    assert.deepEqual(first,second);
    assert.equal(first.receipt.command,ref.draft);
    assert.equal(replaced,1);
    const next=assisted?source.replace("?16","?22"):source.replace("padding:16","padding:22");
    assert.equal(await f.read(),next);
    assert.equal(first.receipt.after.revision,hash(next));
    assert.deepEqual((await save()).receipt,first.receipt);
    await assert.rejects(h.persist("session",{...ref,version:uuid()}),/ID_REUSED/);
    const file=join(f.state,hash(f.root),first.receipt.transaction+"-saved.json");
    const record=JSON.parse(await readFile(file,"utf8"));
    assert.equal(record.original,source);
    assert.equal(record.candidate,next);
    assert.equal(record.reviewed.version,ref.version);
    assert.equal(record.reviewed.intents[0].value,22);
    assert.ok(record.reviewed.snapshot.controls);
    for(const name of ["session","grant","ticket","client","proof"])assert.ok(!(name in record.reviewed));
    await f.restart(true);
    assert.deepEqual((await save()).receipt,first.receipt);
    assert.equal(await f.read(),next);
    assert.equal(replaced,1);
  }
});
test("M09 disconnect, cancellation, ticket expiry and dependency replacement at the final boundary refuse the entire reviewed edit",async t=>{
  for(const mode of ["disconnect","cancel","expiry","dependency"]){
    const {f,h,ref,studio,source,save}=await approved09(t);
    let discard;
    f.hooks.checkpoint=(point,root)=>{
      if(point!=="replace")return;
      if(mode==="disconnect")h.pair(false);
      if(mode==="cancel")discard=studio({action:"discard",draft:ref.draft});
      if(mode==="expiry")f.hooks.time=30001;
      if(mode==="dependency")writeFileSync(join(root,"app.css"),"body{margin:42px}");
    };
    await assert.rejects(save(),/STALE_TARGET|STALE_REVISION/);
    if(discard)assert.equal((await discard).phase,"discarded");
    assert.equal(await f.read(),source);
    assert.equal((await save()).state,"rejected");
    assert.equal(f.saved.length,0);
    assert.deepEqual((await f.request({action:"history"})).history,{undo:0,redo:0});
  }
});
test("M09 lost reply after replacement or publication reconciles once and never verifies from receipt alone",async t=>{
  for(const phase of ["renamed","published"]){
    const {f,h,source,save}=await approved09(t);
    f.hooks.checkpoint=point=>{
      if(point===phase){h.pair(false);throw Error("lost");}
    };
    const result=await save();
    assert.equal(result.state,"saved-unverified");
    assert.equal(await f.read(),source.replace("?16","?22"));
    assert.deepEqual((await save()).receipt,result.receipt);
  }
});

test("M10 reviewed history survives disconnect, duplicate receipts and two fresh restarts", async (t) => {
  for (const assisted of [true, false]) {
    const { f, h, save, source, ref } = await approved09(t, assisted);
    const state = async (undo, redo) =>
      assert.deepEqual((await f.request({ action: "history" })).history, {
        undo,
        redo,
      });
    const first = await save(),
      after = await f.read();
    assert.equal(first.state, "saved-unverified");
    assert.deepEqual((await save()).receipt, first.receipt);
    await state(1, 0);
    h.pair(false);
    const undo = { action: "undo", command: uuid() };
    f.hooks.checkpoint = (point) => {
      if (point === "published") throw Error("lost undo reply");
    };
    f.hooks.verification = "different";
    const undone = await f.request(undo);
    assert.equal(undone.state, "saved-unverified", JSON.stringify(undone));
    assert.equal(undone.receipt.intent, "undo");
    assert.equal(await f.read(), source);
    await state(0, 1);
    f.hooks.checkpoint = undefined;
    for (let i = 0; i < 2; i++) {
      await f.restart(true);
      await state(0, 1);
      assert.equal(
        (await f.request(undo)).receipt.transaction,
        undone.receipt.transaction,
      );
      assert.equal(
        (await f.request({ action: "status", command: ref.draft })).receipt
          .transaction,
        first.receipt.transaction,
      );
    }
    f.hooks.verification = "matched";
    const redo = await f.request({ action: "redo", command: uuid() });
    assert.equal(redo.state, "verified", JSON.stringify(redo));
    assert.equal(await f.read(), after);
    await state(1, 0);
    assert.equal((await f.changes.events()).length, 3);
  }
});

test("M10 stale undo and redo compare exact source and keep the cursor through rejection", async (t) => {
  const { f, save, source } = await approved09(t);
  await save();
  const edited = await f.read();
  for (const action of ["undo", "redo"]) {
    const current = await f.read(),
      external = current + "// user edit\r\n";
    const history = (await f.request({ action: "history" })).history;
    await writeFile(join(f.root, "main.jsx"), external);
    const stale = await f.request({ action, command: uuid() });
    assert.equal(stale.error.code, "HISTORY_CONFLICT");
    assert.match(stale.error.nextAction, /Compare/);
    assert.deepEqual(stale.history, history);
    assert.equal(await f.read(), external);
    await writeFile(join(f.root, "main.jsx"), current);
    for (const proof of [{ viewport: 999 }, { activeStates: ["hover"] }]) {
      f.hooks.proof = proof;
      const denied = await f.request({ action, command: uuid() });
      assert.equal(denied.state, "rejected");
      assert.deepEqual(denied.history, history);
      assert.equal(await f.read(), current);
    }
    f.hooks.proof = {};
    f.hooks.checkpoint = (point) => {
      if (point === "replace") throw Object.assign(Error(), { code: "ENOSPC" });
    };
    const failed = await f.request({ action, command: uuid() });
    assert.equal(failed.error.code, "DISK_FULL");
    assert.deepEqual(failed.history, history);
    assert.equal(await f.read(), current);
    f.hooks.checkpoint = undefined;
    assert.ok((await f.request({ action, command: uuid() })).receipt);
    assert.equal(await f.read(), action === "undo" ? source : edited);
  }
  await f.restart(true);
  assert.deepEqual((await f.request({ action: "history" })).history, {
    undo: 1,
    redo: 0,
  });
});

test("M10 post-save publication failure blocks writes and reconstructs one reviewed receipt", async (t) => {
  const { f, save, ref } = await approved09(t);
  const outcome = f.changes.outcome;
  f.changes.outcome = async () => {
    throw Error("history unavailable");
  };
  const saved = await save();
  f.changes.outcome = outcome;
  assert.equal(saved.state, "saved-unverified");
  assert.equal(saved.error.code, "RECOVERY_REQUIRED");
  assert.ok(saved.receipt);
  assert.ok(await f.commands.mutationBlocked());
  assert.equal(
    (await f.request({ action: "undo", command: uuid() })).error.code,
    "RECOVERY_REQUIRED",
  );
  for (let i = 0; i < 2; i++) {
    await f.restart(true);
    const result = await f.request({ action: "status", command: ref.draft });
    assert.equal(result.receipt.transaction, saved.receipt.transaction);
    assert.deepEqual(result.history, { undo: 1, redo: 0 });
  }
});

test("M10 a reviewed branch and native history share a cursor, preserving unrelated drafts and clearing redo only on save", async (t) => {
  const { f, save, source } = await approved09(t, false);
  await save();
  const { command } = await f.begin();
  await f.request({ action: "update", command, sequence: 1, value: 31 });
  const refused = await f.request({ action: "undo", command: uuid() });
  assert.equal(refused.error.code, "BUSY");
  assert.equal(f.draft.value, 31);
  await f.request({ action: "cancel", command });
  assert.deepEqual(
    (await f.request({ action: "undo", command: uuid() })).history,
    { undo: 0, redo: 1 },
  );
  assert.equal(await f.read(), source);
  const saved = await f.edit(27);
  assert.deepEqual(saved.result.history, { undo: 1, redo: 0 });
  await f.restart(true);
  assert.equal(
    (await f.request({ action: "redo", command: uuid() })).error.code,
    "HISTORY_EMPTY",
  );
  assert.ok((await f.request({ action: "undo", command: uuid() })).receipt);
  assert.equal(await f.read(), source);
});

test("M10 protected controls are revision-bound and checked again before and after reversal", async (t) => {
  const { f, h, studio, prepare } = await hybridFixture(t, {
    source: literal,
    multi: true,
  });
  async function apply(value, protect) {
    const { draft, version } = protect
      ? await studio({
          action: "prepare",
          instance: f.instance,
          scope: "instance",
          intents: [
            { property: "padding", value },
            { property: "width", protect: true },
          ],
        })
      : await prepare(value);
    const ref = { draft, version };
    const { digest } = await studio({ ...ref, action: "review" });
    await studio({ ...ref, action: "approve", digest });
    return h.persist("session", ref);
  }
  const first = await apply(22, true);
  assert.ok(first.receipt);
  await assert.rejects(apply(23, false), /HISTORY_CONFLICT/);
  assert.ok((await apply(24, true)).receipt);
  await f.restart(true);
  f.hooks.width = 199;
  const rejected = await f.request({ action: "undo", command: uuid() });
  assert.equal(
    rejected.error.code,
    "HISTORY_CONFLICT",
    JSON.stringify(rejected),
  );
  assert.deepEqual(rejected.history, { undo: 2, redo: 0 });
  f.hooks.width = 200;
  f.hooks.verify = (check) => {
    f.hooks.verification = check.property === "width" ? "different" : "matched";
  };
  const undo = await f.request({ action: "undo", command: uuid() });
  assert.equal(undo.state, "saved-unverified", JSON.stringify(undo));
  assert.equal(undo.verification, "different");
  assert.deepEqual(undo.history, { undo: 1, redo: 1 });
  assert.equal(await f.read(), literal.replace("padding:16", "padding:22"));
  await f.restart(true);
  const op = await f.begin();
  await f.request({
    action: "update",
    command: op.command,
    sequence: 1,
    value: 26,
  });
  const blocked = await f.request({
    action: "commit",
    command: op.command,
    sequence: 1,
  });
  assert.equal(blocked.error.code, "HISTORY_CONFLICT");
  assert.deepEqual(blocked.history, { undo: 1, redo: 1 });
  assert.ok((await f.request({ action: "undo", command: uuid() })).receipt);
  assert.equal(await f.read(), literal);
  assert.deepEqual((await f.edit(25)).result.history, { undo: 1, redo: 0 });
});

test("M10 an interrupted undo stays pending until dead-writer recovery and never replaces a third revision", async (t) => {
  for (const external of [false, true]) {
    const { f, save, source } = await approved09(t);
    await save();
    const input = { action: "undo", command: uuid() };
    f.hooks.checkpoint = (point) => {
      if (point === "readback") throw Error("unreadable");
    };
    const result = await f.request(input);
    assert.equal(result.state, "uncertain", JSON.stringify(result));
    assert.deepEqual(result.history, { undo: 1, redo: 0 });
    assert.ok(await f.commands.mutationBlocked());
    assert.equal(await f.read(), source);
    const path = join(f.state, hash(f.root), "pending.json");
    const record = JSON.parse(await readFile(path, "utf8"));
    assert.equal(record.change, result.transaction);
    record.pid = 2147483647;
    await writeFile(path, JSON.stringify(record));
    const bytes = external ? source + "// third version" : source;
    if (external) await writeFile(join(f.root, "main.jsx"), bytes);
    for (let i = 0; i < 2; i++) {
      await f.restart(true);
      const recovered = await f.request(input);
      assert.equal(
        recovered.state,
        external ? "uncertain" : "saved-unverified",
      );
      assert.deepEqual(
        recovered.history,
        external ? { undo: 1, redo: 0 } : { undo: 0, redo: 1 },
      );
      assert.equal(await f.read(), bytes);
      assert.equal(await f.commands.mutationBlocked(), external);
      if (!external)
        assert.equal(recovered.receipt.transaction, result.transaction);
    }
  }
});

test("M10 a missing prior receipt blocks a new write even with exact source bytes", async (t) => {
  const { f, save } = await approved09(t, false);
  const first = await save(),
    bytes = await f.read();
  const path = join(
    f.state,
    hash(f.root),
    first.receipt.transaction + "-saved.json",
  );
  const b = await f.begin();
  await f.request({
    action: "update",
    command: b.command,
    sequence: 1,
    value: 23,
  });
  await rename(path, path + ".missing");
  const result = await f.request({
    action: "commit",
    command: b.command,
    sequence: 1,
  });
  assert.equal(result.error.code, "RECOVERY_REQUIRED", JSON.stringify(result));
  assert.deepEqual(result.history, { undo: 1, redo: 0 });
  assert.equal(await f.read(), bytes);
  await rename(path + ".missing", path);
  await f.restart(true);
  assert.deepEqual((await f.request({ action: "history" })).history, {
    undo: 1,
    redo: 0,
  });
});

test("M10 older reviewed receipts are readable without inventing history and inconsistent version 4 pairs block recovery",async t=>{
  for(const legacy of [true,false]){
    const {f,save}=await approved09(t);
    const saved=await save(),bytes=await f.read();
    const file=join(f.state,hash(f.root),saved.receipt.transaction+"-saved.json");
    const record=JSON.parse(await readFile(file,"utf8"));
    assert.equal(record.version,4);
    if(legacy){record.version=3;delete record.liveCommand}
    else record.liveCommand.binding.siteAfter=uuid();
    const {pid,checksum,...data}=record;
    record.checksum=hash(JSON.stringify(data));
    await writeFile(file,JSON.stringify(record));
    await f.restart(true);
    if(legacy){
      assert.deepEqual((await save()).receipt,saved.receipt);
      assert.equal((await f.request({action:"undo",command:uuid()})).error.code,"HISTORY_EMPTY");
      assert.equal(await f.commands.mutationBlocked(),false);
    }else{
      assert.equal(await f.commands.mutationBlocked(),true);
      await assert.rejects(f.request({action:"history"}),/RECOVERY_REQUIRED/);
    }
    assert.equal(await f.read(),bytes);
  }
});

test("M10 index retirement during reviewed history rechecks evidence before reservation only", async t => {
  for (const drift of [false,true]) {
    const {f,save,source}=await approved09(t);
    await save();
    const edited=await f.read();
    let captures=0, writes=0;
    f.hooks.checkpoint=phase=>{if(phase==="replace")writes++};
    f.hooks.capture=async()=>{
      if(++captures!==1)return;
      if(drift)await writeFile(join(f.root,"main.jsx"),edited+"// external");
      assert.ok((await f.registry.port.rescan(f.id)).ok);
    };
    const result=await f.request({action:"undo",command:uuid()});
    if(drift){
      assert.equal(result.error.code,"HISTORY_CONFLICT",JSON.stringify(result));
      assert.equal(await f.read(),edited+"// external");
      assert.deepEqual(result.history,{undo:1,redo:0});
      assert.equal(writes,0);
    }else{
      assert.ok(result.receipt,JSON.stringify(result));
      assert.equal(await f.read(),source);
      assert.deepEqual(result.history,{undo:0,redo:1});
      assert.equal(writes,1);
    }
  }
});

test("Public Hybrid Apply binds confirmation to the validated session and revokes stale approvals",async t=>{
  for(const mode of ["disconnect","expiry","discard","dependency","native","assisted"]){
    const {f,h,ref,source,studio,digest}=await approved09(t,mode!=="native");
    const input={...ref,digest,confirm:true,protocol:"reviewed-apply-v1"};
    await assert.rejects(h.apply("other",input),/STALE_TARGET/);
    await assert.rejects(h.apply("session",{...input,replacement:"99"}),/INVALID_INPUT/);
    await assert.rejects(h.apply("session",{...input,digest:"0".repeat(64)}),/INVALID_PATCH/);
    assert.equal(await f.read(),source);
    if(mode==="disconnect")h.pair(false);
    if(mode==="expiry")f.hooks.time=30001;
    if(mode==="discard")await studio({action:"discard",draft:ref.draft});
    if(mode==="dependency")f.hooks.checkpoint=(point,root)=>{
      if(point==="replace")writeFileSync(join(root,"app.css"),"body{margin:42px}");
    };
    if(mode==="native"||mode==="assisted"){
      const saved=await h.apply("session",input);
      assert.ok(saved.receipt);
      await assert.rejects(h.apply("session",input),/STALE_TARGET/);
      assert.equal(f.saved.length,1);
    }else{
      await assert.rejects(h.apply("session",input),/STALE_TARGET|STALE_REVISION/);
      assert.equal(await f.read(),source);
      assert.equal(f.saved.length,0);
    }
  }
});

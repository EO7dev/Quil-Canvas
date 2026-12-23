import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { connectFrame } from "../src/engine/runtime/frame.ts";
import { selectionIntentChanged } from "../src/engine/inspection/live.ts";

async function frameHarness(
  t,
  {
    supported = true,
    historySupported = false,
    throws = false,
    respond = true,
  } = {},
) {
  const server = {
    project: randomUUID(),
    session: randomUUID(),
    owned: true,
    origin: "http://127.0.0.1:4567",
  };
  const doc = randomUUID(),
    routeInstance = randomUUID(),
    site = randomUUID();
  let channel, challenge, ready, selected;
  let selectionSequence = 0;
  const synced = new Promise((resolve) => {
    ready = resolve;
  });
  const queued = [],
    waiting = [],
    historyQueued = [],
    historyWaiting = [],
    records = new Map();
  const bridge = connectFrame(
    server,
    {
      postMessage(message, origin, [port]) {
        assert.equal(origin, server.origin);
        challenge = message.challenge;
        channel = port;
      },
    },
    () => {
      if (throws) throw Error("view listener failed");
    },
    (value) => {
      selected?.(value);
      selected = undefined;
      if (throws) throw Error("selection listener failed");
    },
  );
  t.after(() => {
    bridge.dispose();
    channel.close();
  });
  const reply = (message, value, extra = {}) =>
    channel.postMessage({
      kind: "inspected",
      doc: message.doc,
      generation: message.generation,
      routeInstance: message.routeInstance,
      request: message.request,
      value,
      ...extra,
    });
  const proof = (message, instance) => ({
    instance,
    routeInstance: message.routeInstance,
    target: { site },
  });
  function success(message) {
    const request = message.preview;
    if (request.action === "cancel") return reply(message, request);
    if (request.action === "begin")
      records.set(request.command, { instance: request.instance, value: 8 });
    const record = records.get(request.command);
    if (request.action === "update") record.value = request.value;
    reply(message, {
      action: request.action,
      command: request.command,
      instance: record.instance,
      value: record.value,
      ...(request.action === "begin" ? {} : { sequence: request.sequence }),
      ...(request.action === "update"
        ? {}
        : { proof: proof(message, record.instance) }),
    });
  }
  channel.onmessage = ({ data: message }) => {
    if (message.kind === "sync") ready(message);
    if (message.kind === "draft" || message.kind === "clear") {
      channel.postMessage({
        kind: message.kind === "draft" ? "applied" : "cleared",
        doc: message.doc,
        request: message.request,
        command: message.command,
        sequence: message.sequence,
      });
    }
    if (message.kind === "inspection" && message.action === "history-target") {
      const deliver = historyWaiting.shift();
      if (deliver) deliver(message);
      else historyQueued.push(message);
      return;
    }
    if (message.kind !== "command-preview") return;
    const deliver = waiting.shift();
    if (deliver) deliver(message);
    else queued.push(message);
    if (respond === true || (typeof respond === "function" && respond(message)))
      success(message);
  };
  const hello = {
    kind: "hello",
    challenge,
    project: server.project,
    session: server.session,
    doc,
    inspection: true,
    ...(supported ? { commandPreview: "padding-v1" } : {}),
    ...(historySupported ? { commandHistoryTarget: "padding-v1" } : {}),
  };
  // An old session cannot establish the new private channel.
  channel.postMessage({ ...hello, session: randomUUID() });
  channel.postMessage(hello);
  channel.postMessage({
    kind: "state",
    doc,
    routeInstance,
    route: "/",
    state: "live",
    moving: false,
    scenarios: [],
  });
  await synced;
  return {
    bridge,
    server,
    channel,
    doc,
    routeInstance,
    reply,
    proof,
    success,
    async selection(intent) {
      const frame = (await bridge.current(server.session)).value;
      const received = new Promise((resolve) => {
        selected = resolve;
      });
      channel.postMessage({
        kind: "selection",
        doc,
        generation: frame.generation,
        routeInstance,
        sequence: ++selectionSequence,
        ...(intent === undefined ? {} : { intent }),
        mode: "edit",
        shields: [],
        observation: null,
        outline: null,
        hover: null,
        highlight: null,
        lost: false,
      });
      return received;
    },
    nextHistory() {
      return historyQueued.length
        ? Promise.resolve(historyQueued.shift())
        : new Promise((resolve) => historyWaiting.push(resolve));
    },
    async next(action) {
      for (;;) {
        const message = queued.length
          ? queued.shift()
          : await new Promise((resolve) => waiting.push(resolve));
        if (message.preview.action === action) return message;
      }
    },
  };
}

test("history target recovery negotiates separately from the padding preview capability", async (t) => {
  const { bridge } = await frameHarness(t);
  assert.equal(bridge.inspection.commandPreviewAvailable, true);
  assert.equal(bridge.inspection.commandHistoryTargetAvailable, false);
  assert.equal(
    (await bridge.inspection.restoreHistory({})).error.code,
    "UNSUPPORTED",
  );
});

test("history target recovery binds the fresh proof and never accepts another source target", async (t) => {
  const f = await frameHarness(t, { historySupported: true });
  const history = {
    command: randomUUID(),
    target: {
      file: randomUUID(),
      site: randomUUID(),
      revision: "a".repeat(64),
    },
    parent: null,
    index: 0,
    siblings: 1,
    parentCount: 0,
    count: 1,
    tag: "article",
    external: false,
    value: 24,
  };
  assert.equal(f.bridge.inspection.commandHistoryTargetAvailable, true);
  assert.equal(
    (
      await f.bridge.inspection.restoreHistory({
        ...history,
        selector: "article",
      })
    ).error.code,
    "INVALID_INPUT",
  );
  const initial = await f.bridge.inspection.restoreHistory(history);
  assert.equal(initial.error.code, "STALE_TARGET");
  assert.equal(initial.error.retryable, true);
  // Legacy observation packets remain usable but cannot grant this new
  // private lookup authority until the guest supplies its intent epoch.
  assert.equal((await f.selection()).mode, "edit");
  assert.equal(
    (await f.bridge.inspection.restoreHistory(history)).error.code,
    "STALE_TARGET",
  );
  await f.selection(0);
  const proof = {
    instance: randomUUID(),
    routeInstance: f.routeInstance,
    target: history.target,
    parent: null,
    index: 0,
    siblings: 1,
    parentCount: 0,
    count: 1,
    tag: "article",
    external: false,
    current: "24px",
    activation: null,
    interactionPreview: null,
  };
  const invalid = f.bridge.inspection.restoreHistory(history);
  f.reply(await f.nextHistory(), {
    ...proof,
    target: { ...history.target, site: randomUUID() },
  });
  assert.equal((await invalid).error.code, "BRIDGE_UNAVAILABLE");
  const stale = f.bridge.inspection.restoreHistory(history);
  const old = await f.nextHistory();
  assert.equal(old.intent, 0);
  await f.selection(1);
  f.reply(old, proof);
  assert.equal((await stale).error.code, "STALE_TARGET");
  const pending = f.bridge.inspection.restoreHistory(history);
  const request = await f.nextHistory();
  assert.deepEqual(request.history, history);
  assert.equal(request.intent, 1);
  f.reply(request, proof);
  const result = await pending;
  assert.equal(result.ok, true);
  assert.deepEqual(result.value, {
    ...proof,
    document: f.doc,
    generation: request.generation,
  });
});

test(
  "managed drafts require their capability while legacy preview stays compatible",
  { timeout: 5000 },
  async (t) => {
    const { bridge, server } = await frameHarness(t, { supported: false });
    assert.equal(bridge.inspection.commandPreviewAvailable, false);
    assert.equal(
      (
        await bridge.inspection.commandPreview({
          action: "begin",
          command: randomUUID(),
          instance: randomUUID(),
        })
      ).error.code,
      "UNSUPPORTED",
    );
    const frame = (await bridge.current(server.session)).value;
    const command = randomUUID();
    assert.equal(
      (
        await bridge.preview({
          command,
          sequence: 1,
          target: { frame, instance: randomUUID(), site: null },
          change: { property: "width", px: 42 },
          sourcePreview: "",
        })
      ).ok,
      true,
    );
    assert.equal((await bridge.clearPreview(command)).ok, true);
  },
);

test(
  "throwing listeners and late old-frame replies cannot replace a current command result",
  { timeout: 5000 },
  async (t) => {
    const errors = [];
    t.mock.method(console, "error", (message) => errors.push(message));
    const h = await frameHarness(t, { throws: true, respond: false });
    const instance = randomUUID(),
      first = randomUUID(),
      second = randomUUID();
    const abandoned = h.bridge.inspection.commandPreview({
      action: "begin",
      command: first,
      instance,
    });
    const old = await h.next("begin");
    h.bridge.invalidate();
    assert.equal((await abandoned).error.code, "STALE_TARGET");

    const pending = h.bridge.inspection.commandPreview({
      action: "begin",
      command: second,
      instance,
    });
    const next = await h.next("begin");
    h.channel.postMessage({
      kind: "selection",
      doc: h.doc,
      generation: next.generation,
      routeInstance: h.routeInstance,
      sequence: 1,
      mode: "edit",
      shields: [],
      observation: null,
      outline: null,
      hover: null,
      highlight: null,
      lost: false,
    });
    h.reply(old, {
      action: "begin",
      command: first,
      instance,
      value: 999,
      proof: h.proof(old, instance),
    });
    h.reply(
      next,
      {
        action: "begin",
        command: second,
        instance,
        value: 999,
        proof: h.proof(next, instance),
      },
      { doc: randomUUID() },
    );
    h.success(next);
    const result = await pending;
    assert.equal(result.ok, true);
    assert.equal(result.value.value, 8);
    assert.equal(result.value.proof.document, h.doc);
    assert.equal(result.value.proof.generation, next.generation);
    assert.equal(h.bridge.listenerFailed, true);
    assert.ok(errors.some((message) => message.includes("preview listener")));
    assert.ok(
      errors.some((message) => message.includes("inspection listener")),
    );

    const finishing = h.bridge.inspection.commandPreview({
      action: "finish",
      command: second,
      sequence: 0,
    });
    h.success(await h.next("finish"));
    assert.equal((await finishing).value.action, "finish");
  },
);

test(
  "lost draft acknowledgement requires acknowledged cancellation before a new command",
  { timeout: 5000 },
  async (t) => {
    let drop = true;
    const h = await frameHarness(t, {
      respond: (message) => {
        if (message.preview.action === "begin" && drop) {
          drop = false;
          return false;
        }
        return true;
      },
    });
    const command = randomUUID(),
      instance = randomUUID();
    const lost = await h.bridge.inspection.commandPreview({
      action: "begin",
      command,
      instance,
    });
    assert.equal(lost.error.code, "TIMEOUT");
    assert.equal(
      (
        await h.bridge.inspection.commandPreview({
          action: "begin",
          command: randomUUID(),
          instance,
        })
      ).error.code,
      "BUSY",
    );
    assert.equal(
      (
        await h.bridge.inspection.commandPreview({
          action: "update",
          command,
          sequence: 1,
          value: 24,
        })
      ).error.code,
      "UNVERIFIED",
    );
    assert.equal(
      (await h.bridge.inspection.commandPreview({ action: "cancel", command }))
        .ok,
      true,
    );
    const next = randomUUID();
    assert.equal(
      (
        await h.bridge.inspection.commandPreview({
          action: "begin",
          command: next,
          instance,
        })
      ).ok,
      true,
    );
    assert.equal(
      (
        await h.bridge.inspection.commandPreview({
          action: "cancel",
          command: next,
        })
      ).ok,
      true,
    );
  },
);

test("guest intent survives generation resets but same-element gestures revoke continuity", async (t) => {
  const f = await frameHarness(t, { historySupported: true });
  assert.equal(f.bridge.inspection.historyIntentReady, false);
  const first = await f.selection(2);
  assert.deepEqual(first.intent,{document:f.doc,epoch:2});
  assert.equal(f.bridge.inspection.historyIntentReady,true);
  f.bridge.invalidate();
  assert.equal(f.bridge.inspection.historyIntentReady,false);
  const rebuilt = await f.selection(2);
  assert.deepEqual(rebuilt.intent,first.intent);
  assert.equal(selectionIntentChanged(first.intent,rebuilt.intent,"same-instance"),false);
  const clicked = await f.selection(3);
  assert.equal(selectionIntentChanged(rebuilt.intent,clicked.intent,"same-instance"),true);
  assert.equal(selectionIntentChanged(clicked.intent,{document:randomUUID(),epoch:0},null),false);
  assert.equal(selectionIntentChanged(clicked.intent,{document:randomUUID(),epoch:1},null),true);
});

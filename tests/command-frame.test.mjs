import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { connectFrame } from "../src/engine/runtime/frame.ts";

async function frameHarness(
  t,
  { supported = true, throws = false, respond = true } = {},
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
  let channel, challenge, ready;
  const synced = new Promise((resolve) => {
    ready = resolve;
  });
  const queued = [],
    waiting = [],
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
    () => {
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

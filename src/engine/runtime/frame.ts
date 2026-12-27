import { liveInspection, type Selection } from "../inspection/live.ts";
import type {
  LiveServer,
  Frame,
  Draft,
  Receipt,
  RenderProof,
  Code,
  Task,
  Result,
  CommandId,
  RuntimePort,
} from "../../../contracts/Quil-Engine-Contract";

export function localRoute(input: unknown): input is string {
  return (
    typeof input === "string" &&
    input.length <= 1024 &&
    /^\/(?!\/)/.test(input) &&
    !/[\\\s\x00-\x1f]/.test(input) &&
    !input.includes("..") &&
    !/%(?:2e|5c|2f)/i.test(input)
  );
}
export interface View {
  routeInstance?: string;
  state: "loading" | "live" | "failed" | "rebuilding";
  route: string;
  moving: boolean;
  scenarios: string[];
}
const error = (code: Code, message: string): Result<never> => ({
  ok: false,
  error: {
    module: "runtime",
    code,
    message,
    retryable: true,
    nextAction: "Refresh the preview and inspect the current revision.",
  },
});
const stale = () => error("STALE_TARGET", "The rendered target changed.");
const uid = () => crypto.randomUUID();
const sameFrame = (a: Frame, b: Frame) =>
  a.project === b.project &&
  a.session === b.session &&
  a.document === b.document &&
  a.generation === b.generation &&
  a.viewport === b.viewport;

// One in-memory handoff for a framework reload of the primary iframe.
export type ReloadSlot = {
  pending?: { session: string; origin: string; route: string; expires: number;
    fields: string[][]; scroll: number[] };
};

// The parent transfers a fresh private port directly to the intended WindowProxy
// with an exact targetOrigin. No ambient window message can acknowledge a draft.
export function connectFrame(
  server: LiveServer,
  target: Window,
  notify: (view: View) => void,
  select: (s: Selection) => void = () => {},
  continuity?: ReloadSlot,
) {
  const { port1: port, port2 } = new MessageChannel(),
    challenge = uid();
  let frame: Frame | undefined,
    view: View | undefined,
    disposed = false;
  let last = Date.now(),
    draft: Draft | undefined;
  let interrupted: Draft | undefined;
  let listenerFailed = false;
  function publish(next: View) {
    try { notify(next); }
    catch {
      listenerFailed = true;
      console.error("Quil preview listener failed; command results remain available.");
    }
  }
  const retired = new Set<string>();
  const pending = new Map<
    string,
    {
      kind: string;
      command: string;
      sequence: number;
      finish: (result: Result<void>) => void;
    }
  >();
  function update(
    payload: { kind: string; command: string; sequence: number },
    expected: string,
  ): Task<void> {
    const request = uid();
    return new Promise((resolve) => {
      const timeout = setTimeout(
        () =>
          finish(
            error("TIMEOUT", "The preview did not acknowledge the change."),
          ),
        1200,
      );
      function finish(result: Result<void>) {
        clearTimeout(timeout);
        pending.delete(request);
        resolve(result);
      }
      pending.set(request, {
        kind: expected,
        command: payload.command,
        sequence: payload.sequence,
        finish,
      });
      port.postMessage({ ...payload, request });
    });
  }
  let proof:
    | {
        command: string;
        cancel: () => void;
        accept: (msg: MessageEvent["data"]) => void;
      }
    | undefined;
  function clear(ack = false) {
    if (!draft) return;
    const message = {
      kind: "clear",
      doc: frame?.document,
      route: view?.route,
      command: draft.command,
      sequence: draft.sequence,
    };
    retired.add(draft.command);
    draft = undefined;
    if (ack) return update(message, "cleared");
    port.postMessage(message);
  }
  const inspection = liveInspection(
    port,
    () => (ready() ? frame : undefined),
    () => view?.route,
    select,
  );
  function invalidate(sync = true) {
    inspection.invalidate();
    if (draft) interrupted = structuredClone(draft);
    clear();
    proof?.cancel();
    for (const item of pending.values()) item.finish(stale());
    if (frame)
      frame = {
        ...frame,
        generation: frame.generation + 1,
        viewport: uid() as Frame["viewport"],
      };
    if (sync && frame && view?.routeInstance)
      inspection.sync(frame, view.route, view.routeInstance);
  }
  port.onmessage = ({ data: m }) => {
    if (
      disposed ||
      !m ||
      typeof m.doc !== "string" ||
      !m.doc ||
      m.doc.length > 64
    )
      return;
    if (!frame) {
      if (
        m.kind !== "hello" ||
        m.challenge !== challenge ||
        m.project !== server.project ||
        m.session !== server.session
      )
        return;
      const prior = continuity?.pending;
      if (continuity) delete continuity.pending;
      if (prior && m.reloaded === true && prior.session === server.session &&
          prior.origin === server.origin && prior.expires > performance.now())
        port.postMessage({ kind: "restore-fields", doc: m.doc, route: prior.route,
          fields: prior.fields, scroll: prior.scroll });
      inspection.enable(m.inspection === true, m.commandPreview === "padding-v1",
        m.commandHistoryTarget === "padding-v1");
      frame = {
        project: server.project,
        session: server.session,
        document: m.doc as Frame["document"],
        generation: 1,
        viewport: uid() as Frame["viewport"],
      };
      return;
    }
    if (m.doc !== frame.document) return;
    if (continuity && m.kind === "leaving") {
      delete continuity.pending;
      if (!view || view.route !== m.route || !Array.isArray(m.fields) ||
          m.fields.length > 32 || !m.fields.every((row: unknown) =>
            Array.isArray(row) && row.length === 3 &&
            row.every(x => typeof x === "string" && x.length <= 2048)) ||
          !Array.isArray(m.scroll) || m.scroll.length !== 2 || !m.scroll.every(Number.isFinite)) return;
      const saved = continuity.pending = {session: server.session, origin: server.origin,
        route: view.route, expires: performance.now()+30000, fields: m.fields, scroll: m.scroll};
      window.setTimeout(() => {
        if (continuity.pending === saved) delete continuity.pending;
      }, 30000);
      return;
    }
    if (m.kind === "selection" || m.kind === "inspected") {
      inspection.receive(m);
      return;
    }
    const item = pending.get(m.request);
    if (
      item &&
      item.kind === m.kind &&
      item.command === m.command &&
      item.sequence === m.sequence
    ) {
      item.finish({ ok: true, value: undefined });
      return;
    }
    if (m.kind === "proof") {
      proof?.accept(m);
      return;
    }
    if (
      m.kind !== "state" ||
      !localRoute(m.route) ||
      !["loading", "live", "failed", "rebuilding"].includes(m.state) ||
      typeof m.moving !== "boolean" ||
      !Array.isArray(m.scenarios) ||
      m.scenarios.length > 24 ||
      !m.scenarios.every(localRoute)
    )
      return;
    const changed =
      !view ||
      view.routeInstance !== m.routeInstance ||
      view.route !== m.route ||
      view.state !== m.state ||
      Date.now() - last > 2600;
    if (view && changed) invalidate(false);
    last = Date.now();
    view = {
      route: m.route,
      routeInstance: m.routeInstance,
      state: m.state,
      moving: m.moving,
      scenarios: m.scenarios,
    };
    if (changed) inspection.sync(frame, m.route, m.routeInstance);
    publish(view);
  };
  target.postMessage(
    {
      kind: "quil-connect",
      ...(continuity ? { continuity: true } : {}),
      bridge: server.bridge,
      project: server.project,
      session: server.session,
      challenge,
    },
    server.origin,
    [port2],
  );
  const ready = () =>
    !disposed && view?.state === "live" && Date.now() - last < 2600;
  const operations: Pick<
    RuntimePort,
    "current" | "preview" | "clearPreview" | "awaitRender"
  > = {
    async current(session) {
      return frame && frame.session === session && ready()
        ? { ok: true, value: { ...frame } }
        : stale();
    },
    async preview(next) {
      if (
        !ready() ||
        !frame ||
        !next?.target?.frame ||
        !sameFrame(next.target.frame, frame) ||
        proof ||
        !next.command ||
        retired.has(next.command) ||
        !Number.isSafeInteger(next.sequence) ||
        next.sequence < 1
      )
        return stale();
      if (
        draft &&
        (draft.command !== next.command ||
          draft.sequence >= next.sequence ||
          draft.target.instance !== next.target.instance ||
          draft.change.property !== next.change.property)
      )
        return stale();
      const c = next.change;
      if (
        !c ||
        !("px" in c) ||
        !Number.isSafeInteger(c.px) ||
        c.px < 0 ||
        c.px > 10000 ||
        !["width", "height", "padding", "border-radius"].includes(c.property)
      )
        return error("UNSUPPORTED", "Unsupported draft.");
      draft = structuredClone(next);
      const message = {
        kind: "draft",
        doc: frame.document,
        route: view?.route,
        instance: next.target.instance,
        command: next.command,
        sequence: next.sequence,
        property: c.property,
        value: c.px,
      };
      return update(message, "applied");
    },
    async clearPreview(command: CommandId) {
      if (draft?.command !== command) return stale();
      return clear(true)!;
    },
    async awaitRender(session, receipt: Receipt, timeout): Task<RenderProof> {
      if (
        !frame ||
        !ready() ||
        frame.session !== session ||
        receipt.project !== frame.project ||
        !receipt.transaction ||
        receipt.before.file !== receipt.after.file ||
        receipt.before.revision === receipt.after.revision ||
        !Number.isSafeInteger(timeout) ||
        timeout < 1 ||
        timeout > 30000 ||
        proof ||
        (draft && draft.command !== receipt.command)
      )
        return stale();
      clear();
      const expected = { ...frame },
        request = uid(),
        applied = { ...receipt.after },
        appearance = structuredClone(receipt.appearance),
        transaction = receipt.transaction;
      return new Promise((resolve) => {
        const finish = (result: Result<RenderProof>) => {
          clearTimeout(timer);
          clearInterval(interval);
          proof = undefined;
          resolve(result);
        };
        const check = () =>
          port.postMessage({
            kind: "prove",
            appearance,
            doc: expected.document,
            route: view?.route,
            command: receipt.command,
            file: applied.file,
            transaction,
            request,
          });
        const interval = setInterval(check, 120),
          timer = setTimeout(
            () =>
              finish(
                error("TIMEOUT", "Saved revision has not been confirmed."),
              ),
            timeout,
          );
        proof = {
          command: receipt.command,
          cancel: () => finish(stale()),
          accept: (m) => {
            if (
              m.request === request &&
              m.transaction === transaction &&
              m.file === applied.file &&
              m.revision === applied.revision &&
              (!appearance ||
                (m.instance === appearance.instance &&
                  m.width === appearance.width &&
                  typeof m.output === "string" &&
                  /^[a-f0-9]{64}$/.test(m.output))) &&
              frame &&
              sameFrame(expected, frame) &&
              ready()
            )
              finish({
                ok: true,
                value: { frame: expected, applied, transaction },
              });
          },
        };
        check();
      });
    },
  };
  return {
    ...operations,
    inspection,
    interruptedDraft: () => structuredClone(interrupted),
    get listenerFailed() { return listenerFailed || inspection.listenerFailed; },
    invalidate,
    expired: () => Date.now() - last > 2600,
    dispose() {
      disposed = true;
      invalidate(false);
      port.close();
    },
  };
}

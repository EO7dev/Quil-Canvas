import { HybridDraft } from "./HybridDraft";
import { Inspector, LivePadding, Outlines } from "./LiveInspector";
import { emptySelection } from "../engine/inspection/live";
import { share, explain } from "../engine/inspection/share";
import { useEffect, useRef, useState } from "react";
import type {
  LiveServer,
  VisualRequest,
  RenderCheck,
  VisualResult,
  Task,
  RegisteredCase,
  InteractionState,
  StudioRuntime,
  Catalog,
} from "../../contracts/Quil-Engine-Contract";
import { connectFrame, localRoute, type View } from "../engine/runtime/frame";
import { useLivePadding, sizingName, type LivePaddingController } from "./useLivePadding";

export function LivePreview({
  server,
  api,
  catalog,
  connection,
  stale,
  onRescan,
  onStop,
}: {
  server: LiveServer;
  api: StudioRuntime;
  catalog: Catalog;
  connection: string;
  stale: boolean;
  onRescan: () => Promise<string>;
  onStop: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    frame = useRef<HTMLIFrameElement>(null);
  const observed = useRef("unavailable");
  const failedOwnedSession = useRef<string | undefined>(undefined);
  const bridge = useRef<ReturnType<typeof connectFrame> | null>(null);
  const paddingCurrent = useRef<LivePaddingController | null>(null);
  const historyRestoreGuard = useRef((command: string) =>
    paddingCurrent.current?.canRestoreHistory(command) ?? false);
  const [selection, setSelection] = useState(emptySelection),
    [zoom, setZoom] = useState(1),
    [switching, setSwitching] = useState(false);
  const [cases, setCases] = useState<RegisteredCase[]>([]),
    [play, setPlay] = useState("idle"),
    [motion, setMotion] = useState("running");
  async function playback(item?: RegisteredCase) {
    padding.invalidateHistoryTarget();
    if (!(await padding.beforeChange())) return;
    const active = bridge.current;
    if (!active) return;
    setSwitching(true);
    if (item) {
      const permit = await api.authorizeCase?.(server.session, item.id);
      if (
        !permit?.ok ||
        permit.value !== item.version ||
        active !== bridge.current
      ) {
        setSwitching(false);
        fail(
          "Scenario unavailable or changed. Refresh the state list and try again.",
        );
        return;
      }
    }
    const result = await active.inspection.scenario(
      item ? "activate_scenario" : "reset_scenario",
      item,
    );
    if (bridge.current === active) {
      setPlay(result.ok ? (item ? "verified" : "idle") : "check state");
      fail(
        result.ok
          ? ""
          : result.error.message + " Reset or refresh the preview.",
      );
    }
    setSwitching(false);
  }
  useEffect(
    () => setMotion("running"),
    [selection.observation?.target.instance],
  );
  const [lastEdit, setLastEdit] = useState<{
    message: string;
    undo?: string;
    check?: RenderCheck;
    route?: string;
  }>();
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!lastEdit?.check || saving) return;
    let cancelled = false,
      timer: number;
    const until = Date.now() + 6000;
    const { check, route } = lastEdit;
    async function verify() {
      const active = bridge.current;
      const result = await active?.inspection.verifyRender(check!);
      if (cancelled) return;
      const state =
        active === bridge.current && route === lastRoute.current && result?.ok
          ? result.value
          : "waiting";
      if (state !== "matched" && Date.now() < until) {
        timer = window.setTimeout(verify, 250);
        return;
      }
      const message =
        state === "matched"
          ? check!.interactionPreview?"Saved · CSS state preview matches":"Saved · Live value matches"
          : state === "inactive"
            ? "Saved · Rule inactive in this view"
            : state === "different"
              ? "Saved · Live value differs"
              : "Saved · Render unverified";
      setLastEdit((old) =>
        old === lastEdit ? { message, undo: old?.undo } : old,
      );
    }
    void verify();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [lastEdit, saving]);
  async function visual(
    input: VisualRequest | { undo: string },
  ): Task<VisualResult> {
    const stale = {
      ok: false,
      error: {
        module: "mapping",
        code: "STALE_TARGET",
        message: "Select the element again.",
        nextAction: "Select again.",
        retryable: true,
      },
    } as const;
    const active = bridge.current;
    if (!api.visual || !active || saving || padding.locked) return stale;
    const apply = "undo" in input || !!input.commit;
    if (apply) padding.invalidateHistoryTarget();
    if (apply) setSaving(true);
    try {
      let payload;
      if ("undo" in input) payload = input;
      else {
        const { instance, ...request } = input;
        const proof = await active.inspection.visual(
          instance,
          request.property,
        );
        if (!proof.ok) return proof;
        if (active !== bridge.current) return stale;
        payload = { ...request, proof: proof.value };
      }
      const result = await api.visual(server.session, JSON.stringify(payload));
      if (result.ok && result.value.status === "saved")
        setLastEdit({
          message: result.value.check
            ? "Saved · Checking live value"
            : "Saved · Render unverified",
          check: result.value.check,
          route: lastRoute.current,
          undo: result.value.undo,
        });
      else if (result.ok && result.value.status === "undone")
        setLastEdit({ message: "Change undone" });
      else if (!result.ok && apply)
        setLastEdit((old) => ({
          undo: old?.undo,
          message: result.error.message,
        }));
      return result;
    } finally {
      if (apply) setSaving(false);
    }
  }
  const editing = selection.mode === "edit";
  async function point(x: number, y: number) {
    padding.invalidateHistoryTarget();
    const active = bridge.current;
    if (!active) return;
    const current = await active.current(server.session);
    if (!current.ok) return;
    const hit = await active.inspection.hitTest(current.value, { x, y });
    if (active === bridge.current && hit.ok)
      await inspect("select", hit.value?.instance ?? null);
  }
  async function inspect(action: "mode" | "select", id: string | null = null) {
    padding.invalidateHistoryTarget();
    if (!(await padding.beforeChange())) return;
    const active = bridge.current;
    if (!active) return;
    setSwitching(true);
    const result =
      action === "mode"
        ? await active.inspection.mode(
            server.session,
            editing ? "interact" : "edit",
          )
        : await active.inspection.select(id);
    if (active === bridge.current)
      fail(
        result.ok ? "" : result.error.message + " " + result.error.nextAction,
      );
    setSwitching(false);
  }
  useEffect(() => {
    if (!server.instrumented || !api.inspection) return;
    const exchange = api.inspection;
    let stopped = false;
    async function listen() {
      while (!stopped) {
        const res = await exchange(server.session, "poll");
        if (stopped) return;
        if (!res.ok) {
          await new Promise((r) => setTimeout(r, 800));
          continue;
        }
        if (!res.value) continue;
        const active = bridge.current;
        const reply = await share(active, server.session, res.value, api, historyRestoreGuard.current);
        if (stopped) return;
        await exchange(
          server.session,
          JSON.stringify(
            active === bridge.current
              ? reply
              : res.value.tool === "command_verify"
                ? { request: reply.request, value: "waiting" }
                : ["get_selection", "command_capture", "command_history_target"].includes(res.value.tool)
                  ? { request: reply.request, error: "BRIDGE_UNAVAILABLE" }
                  : { request: reply.request, error: "STALE_TARGET" },
          ),
        );
      }
    }
    void listen().catch(() => {
      if (!stopped) fail("Inspection connection lost. Reopen the preview.");
    });
    return () => {
      stopped = true;
    };
  }, [api, server]);
  const [route, setRoute] = useState("/"),
    [input, setInput] = useState("/"),
    [width, setWidth] = useState(1280);
  const viewportWidth = Math.min(3840, Math.max(240, width));
  const [view, setView] = useState<View>(),
    [version, reload] = useState(0);
  const [blank, setBlank] = useState(false);
  const [error, fail] = useState(""),
    [health, setHealth] = useState(""),
    [expired, expire] = useState(false);
  const [indexError, setIndexError] = useState(""),
    [busy, setBusy] = useState(false);
  const scanning = useRef(false),
    lastRoute = useRef("/");
  async function navigate(path: string) {
    if (
      !localRoute(path) ||
      new URL(path, server.origin).origin !== server.origin
    ) {
      fail("Use a local path starting with /.");
      return;
    }
    if (/(^|\/)(:[\w]+|\*|\[[^/]+\])/.test(path)) {
      setInput(path);
      fail("Replace the route parameter with an actual value and choose Go.");
      return;
    }
    padding.invalidateHistoryTarget();
    if (!(await padding.beforeChange())) return;
    observed.current = "unavailable";
    bridge.current?.dispose();
    bridge.current = null;
    setRoute(path);
    setInput(path);
    lastRoute.current = path;
    reload((n) => n + 1);
    setView(undefined);
    expire(false);
    fail("");
  }
  function loaded() {
    observed.current = "unavailable";
    bridge.current?.dispose();
    setView(undefined);
    expire(false);
    const target = frame.current?.contentWindow;
    if (!target || !server.instrumented) return;
    bridge.current = connectFrame(
      server,
      target,
      (next) => {
        observed.current = next.state;
        setView(next);
        expire(false);
        if (lastRoute.current !== next.route) {
          paddingCurrent.current?.invalidateHistoryTarget();
          lastRoute.current = next.route;
          setInput(next.route);
        }
      },
      (next) => {
        paddingCurrent.current?.observeSelection(next.observation?.target.instance ?? null, next.mode, next.lost, next.intent);
        setSelection(next);
      },
    );
  }
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    let stopped = false,
      timer: number;
    async function tick() {
      const res = await api.status(server.session);
      if (stopped) return;
      if (!res.ok && res.error.code !== "BUSY") setHealth(res.error.message);
      if (res.ok) {
        // An owned host's failed phase is terminal for this session. Unlike
        // a missing bridge/network signal it authorizes retiring the frame.
        failedOwnedSession.current = server.owned && res.value.phase === "failed" ? server.session : undefined;
        setHealth(
          res.value.phase === "failed"
            ? "Development server stopped. Stop this preview and reopen the application."
            : "",
        );
      }
      if (
        res.ok &&
        server.instrumented &&
        bridge.current?.inspection.available
      ) {
        const active = bridge.current;
        const items = res.value.cases ?? [];
        const result = await active.inspection.configure(items);
        if (stopped) return;
        if (active === bridge.current) {
          setCases(result.ok ? items : []);
          setPlay(
            res.value.cases === null
              ? "registry unavailable"
              : result.ok
                ? result.value
                : "unavailable",
          );
        }
      }
      if (res.ok && server.instrumented)
        await api.report?.(
          server.session,
          bridge.current?.expired() ? "unavailable" : observed.current,
        );
      if (stopped) return;
      if (res.ok && res.value.probe && server.instrumented) {
        const { request, receipt } = res.value.probe;
        const active = bridge.current;
        const proof = await active?.awaitRender(server.session, receipt, 1500);
        if (stopped) return;
        await api.evidence?.(
          server.session,
          request +
            (proof?.ok && active === bridge.current
              ? ".confirmed"
              : ".unverified"),
        );
      }
      if (!stopped) timer = window.setTimeout(tick, 1000);
    }
    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
      observed.current = "unavailable";
      bridge.current?.dispose();
      el.close();
    };
  }, [api, server]);
  useEffect(() => {
    setBlank(false);
    const slow = setTimeout(() => setBlank(true), 8000);
    const start = Date.now();
    const timer = setInterval(() => {
      if (
        server.instrumented &&
        (bridge.current?.expired() ?? Date.now() - start > 5000)
      )
        expire(true);
    }, 400);
    return () => {
      clearInterval(timer);
      clearTimeout(slow);
    };
  }, [server, version]);
  async function rescan(automatic = false) {
    if (scanning.current) return;
    // A catalog notification from our previous save is not a new user
    // intent. Never cancel an active gesture just to perform background
    // maintenance; the host refreshes and verifies revisions for commands.
    if (automatic ? paddingCurrent.current?.locked : !(await padding.beforeChange())) return;
    scanning.current = true;
    try {
      setIndexError(await onRescan());
    } finally {
      scanning.current = false;
    }
  }
  async function stop() {
    padding.invalidateHistoryTarget();
    if (failedOwnedSession.current !== server.session && !(await padding.beforeChange())) {
      // A failed in-memory draft cannot acknowledge restoration after its
      // owned server has died. The host still reconciles commands and stops
      // the process; don't bypass restoration for a healthy/unknown runtime.
      if (!server.owned) return;
      const status = await api.status(server.session);
      if (!status.ok || status.value.phase !== "failed") return;
      failedOwnedSession.current = server.session;
    }
    setBusy(true);
    let result = await api.stop(server.session);
    // BUSY means the operation was refused before dispatch. Never replay a
    // stop whose outcome is unknown, including a lost network response.
    for (const delay of [60, 140, 300, 600]) {
      if (result.ok || result.error.code !== "BUSY" || !result.error.retryable)
        break;
      await new Promise((resolve) => setTimeout(resolve, delay));
      result = await api.stop(server.session);
    }
    if (result.ok) onStop();
    else {
      fail(result.error.message + " " + result.error.nextAction);
      setBusy(false);
    }
  }
  const reason =
    connection ||
    health ||
    indexError ||
    error ||
    (blank && view?.state === "loading"
      ? "No visible application content yet. Check the entry point or refresh."
      : "") ||
    (expired
      ? "No preview response. Check framing permissions and refresh."
      : view?.state === "failed"
        ? "Application error. Check the build, then refresh."
        : "");
  const status =
    connection || health || expired || indexError || view?.state === "failed"
      ? "Unavailable"
      : !server.instrumented
        ? "Interact only · unverified"
        : view?.state === "live"
          ? "Live"
          : view?.state === "rebuilding"
            ? "Updating"
            : "Waiting for content";
  const padding = useLivePadding({
    api,
    session: server.session,
    instance: selection.observation?.target.instance ?? null,
    identity: JSON.stringify([
      server.session, selection.observation?.target.instance ?? null,
      view?.routeInstance ?? null, lastRoute.current, viewportWidth, zoom, editing, status,
    ]),
    onSaved: () => setLastEdit(undefined),
  });
  paddingCurrent.current = padding;
  useEffect(() => {
    if (!stale || connection || indexError || padding.locked) return;
    const timer = setTimeout(() => void rescan(true), 250);
    return () => clearTimeout(timer);
  }, [stale, connection, indexError, catalog, padding.locked]);
  async function resizeViewport(next: number) {
    padding.invalidateHistoryTarget();
    if (!(await padding.beforeChange())) return;
    bridge.current?.invalidate();
    setWidth(next);
  }
  return (
    <dialog
      ref={dialog}
      className="runtime"
      aria-label="Application preview"
      onCancel={(e) => {
        e.preventDefault();
        if (padding.locked) {
          void padding.cancel();
          return;
        }
        if (editing && selection.observation)
          void inspect("select", selection.observation.parent);
      }}
    >
      <header>
        <strong>{catalog.label}</strong>
        <span role="status">{status}</span>
        {lastEdit && (
          <span role="status">
            {lastEdit.message}{" "}
            {lastEdit.undo && (
              <button
                disabled={saving || padding.locked}
                onClick={() => void visual({ undo: lastEdit.undo! })}
              >
                Undo size change
              </button>
            )}
          </span>
        )}
        {(padding.history.undo > 0 || padding.history.redo > 0) && (
          <span className="live-padding-history">
            <button disabled={saving || padding.locked || padding.history.undo === 0} onClick={() => void padding.undo()}>Undo {sizingName(padding.history.undoProperty ?? "padding")} adjustment</button>
            <button disabled={saving || padding.locked || padding.history.redo === 0} onClick={() => void padding.redo()}>Redo {sizingName(padding.history.redoProperty ?? "padding")} adjustment</button>
          </span>
        )}
        {server.instrumented && (
          <button
            disabled={
              switching ||
              status !== "Live" ||
              !bridge.current?.inspection.available
            }
            aria-pressed={editing}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => void inspect("mode")}
          >
            {editing ? "Interact" : "Edit"}
          </button>
        )}
        <label>
          Zoom{" "}
          <select
            aria-label="Canvas zoom"
            value={zoom}
            onChange={(event) => {
              const next = Number(event.target.value);
              padding.invalidateHistoryTarget();
              void padding.beforeChange().then((ok) => { if (ok) setZoom(next); });
            }}
          >
            {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2].map((z) => (
              <option value={z} key={z}>
                {z * 100}%
              </option>
            ))}
          </select>
        </label>
        <button onClick={() => navigate(lastRoute.current)}>Refresh</button>
        <button disabled={busy} onClick={stop}>
          {server.owned ? "Stop preview" : "Disconnect"}
        </button>
      </header>
      <section className={editing || padding.visible ? "inspecting" : ""}>
        <div className="routes">
          <b>Pages</b>
          {catalog.pages.map((p) => (
            <button
              key={p.id}
              disabled={!p.pattern}
              onClick={() => navigate(p.pattern!)}
            >
              {p.pattern ?? "Unresolved route"}
            </button>
          ))}
          <button onClick={() => { padding.invalidateHistoryTarget(); void rescan(); }}>Rescan project</button>
          <p>
            {stale
              ? "Catalog may be stale"
              : catalog.components.length + " component candidates"}
          </p>
          <p>
            {catalog.states.length} state hints · {catalog.animations.length}{" "}
            motion hints
          </p>
          {view?.moving && <p>Motion observed</p>}
          {server.instrumented && status === "Live" && (
            <>
              {["page", "component"].map((scope) => {
                const items = cases.filter(
                  (r) => r.scope === scope && r.route === view?.route,
                );
                return items.length ? (
                  <div key={scope}>
                    <b>
                      {scope === "page" ? "Page states" : "Component states"}
                    </b>
                    {items.map((r) => (
                      <button
                        key={r.id}
                        disabled={r.stale || switching || play !== "idle"}
                        onClick={() => void playback(r)}
                      >
                        {r.label}
                        {r.stale ? " · stale" : ""}
                      </button>
                    ))}
                  </div>
                ) : null;
              })}
              {play !== "idle" && (
                <>
                  <p>Scenario · {play}</p>
                  <button disabled={switching} onClick={() => void playback()}>
                    Reset scenario
                  </button>
                </>
              )}
              {editing && selection.observation && (
                <button
                  onClick={async () => {
                    padding.invalidateHistoryTarget();
                    if (!(await padding.beforeChange())) return;
                    const target = selection.observation?.target.instance;
                    if (!target) return;
                    const result =
                      await bridge.current?.inspection.motion(target);
                    if (result?.ok) setMotion(result.value);
                    else fail("No supported animation on this element.");
                  }}
                >
                  {motion === "paused" ? "Resume motion" : "Pause motion"}
                </button>
              )}
            </>
          )}
          {!!view?.scenarios.length && <b>App scenarios</b>}
          {view?.scenarios.map((s, i) => (
            <button key={i} onClick={() => navigate(s)}>
              {s}
            </button>
          ))}
          <p>
            {server.owned
              ? "Started by Quil"
              : server.instrumented
                ? "External server · Quil plugin connected"
                : "External server. Rendering cannot be confirmed."}
          </p>
        </div>
        <div className="surface">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              navigate(input);
            }}
          >
            <input
              aria-label="Local route"
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <button>Go</button>
            {[390, 768, 1280].map((w) => (
              <button
                type="button"
                aria-pressed={width === w}
                key={w}
                onClick={() => void resizeViewport(w)}
              >
                {w}
              </button>
            ))}
            <input
              type="number"
              aria-label="Viewport width"
              min={240}
              max={3840}
              value={width}
              onChange={(e) => {
                void resizeViewport(e.target.valueAsNumber || 0);
              }}
              onBlur={() => setWidth((n) => Math.min(3840, Math.max(240, n)))}
            />
          </form>
          {reason && <div role="alert">{reason}</div>}
          <div className="viewport">
            <div
              className="inspect-stage"
              style={{ width: viewportWidth * zoom }}
            >
              <iframe
                title="Imported application"
                key={version}
                ref={frame}
                style={{
                  width: viewportWidth,
                  transform: "scale(" + zoom + ")",
                }}
                sandbox="allow-scripts allow-same-origin allow-forms"
                referrerPolicy="no-referrer"
                src={server.origin + route}
                onLoad={loaded}
              />
              {((editing && status === "Live") || padding.locked) && (
                <Outlines value={editing && status === "Live" ? selection : emptySelection} zoom={zoom} onPoint={point} padding={padding} />
              )}
            </div>
          </div>
        </div>
        {editing ? (
          <Inspector
            hybrid={api.hybrid && selection.observation && status==="Live" ?
              <HybridDraft key={server.session+selection.observation.target.instance}
                apply={api.hybridApply && server.owned && server.instrumented && catalog.framework==="react-vite"
                  ? padding.applyReviewed : undefined}
                send={api.hybrid} session={server.session} instance={selection.observation.target.instance}
                site={selection.observation.target.site} project={server.project}
                disabled={saving||padding.locked||!!selection.observation.interactionPreview}/> : undefined}
            visual={visual}
            saving={saving || padding.locked}
            padding={padding}
            interaction={(instance,state:InteractionState|"clear")=>{
              padding.invalidateHistoryTarget();
              const active=bridge.current;
              if(!active)return Promise.resolve({ok:false,error:{module:"inspection",code:"STALE_TARGET",
                message:"Select the current element again.",nextAction:"Select again.",retryable:true}});
              return active.inspection.interaction(instance,state);
            }}
            map={(id, p, review) =>
              explain(bridge.current, api, server.session, id, p, review)
            }
            value={status === "Live" ? selection.observation : null}
            lost={selection.lost || status !== "Live"}
            select={(id) => void inspect("select", id)}
          />
        ) : padding.visible ? (
          <aside className="inspect-panel" aria-label="Live adjustment">
            <LivePadding padding={padding} />
          </aside>
        ) : null}
      </section>
    </dialog>
  );
}

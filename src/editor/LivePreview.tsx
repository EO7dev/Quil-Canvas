import { useEffect, useRef, useState } from "react";
import type {
  LiveServer,
  StudioRuntime,
  Catalog,
} from "../../contracts/Quil-Engine-Contract";
import { connectFrame, localRoute, type View } from "../engine/runtime/frame";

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
  const bridge = useRef<ReturnType<typeof connectFrame> | null>(null);
  const [route, setRoute] = useState("/"),
    [input, setInput] = useState("/"),
    [width, setWidth] = useState(1280);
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
  function navigate(path: string) {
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
    bridge.current = connectFrame(server, target, (next) => {
      observed.current = next.state;
      setView(next);
      expire(false);
      if (lastRoute.current !== next.route) {
        lastRoute.current = next.route;
        setInput(next.route);
      }
    });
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
      if (res.ok)
        setHealth(
          res.value.phase === "failed"
            ? "Development server stopped. Stop this preview and reopen the application."
            : "",
        );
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
      if (res.ok && server.instrumented)
        await api.report?.(
          server.session,
          bridge.current?.expired() ? "unavailable" : observed.current,
        );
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
  async function rescan() {
    if (scanning.current) return;
    scanning.current = true;
    try {
      setIndexError(await onRescan());
    } finally {
      scanning.current = false;
    }
  }
  useEffect(() => {
    if (!stale || connection || indexError) return;
    const timer = setTimeout(() => void rescan(), 250);
    return () => clearTimeout(timer);
  }, [stale, connection, indexError, catalog]);
  async function stop() {
    setBusy(true);
    const result = await api.stop(server.session);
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
  return (
    <dialog
      ref={dialog}
      className="runtime"
      aria-label="Application preview"
      onCancel={(e) => e.preventDefault()}
    >
      <header>
        <strong>{catalog.label}</strong>
        <span role="status">{status}</span>
        <button onClick={() => navigate(lastRoute.current)}>Refresh</button>
        <button disabled={busy} onClick={stop}>
          {server.owned ? "Stop preview" : "Disconnect"}
        </button>
      </header>
      <section>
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
          <button onClick={rescan}>Rescan project</button>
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
                onClick={() => {
                  bridge.current?.invalidate();
                  setWidth(w);
                }}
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
                bridge.current?.invalidate();
                setWidth(e.target.valueAsNumber || 0);
              }}
              onBlur={() => setWidth((n) => Math.min(3840, Math.max(240, n)))}
            />
          </form>
          {reason && <div role="alert">{reason}</div>}
          <div className="viewport">
            <iframe
              title="Imported application"
              key={version}
              ref={frame}
              style={{ width: Math.min(3840, Math.max(240, width)) }}
              sandbox="allow-scripts allow-same-origin allow-forms"
              referrerPolicy="no-referrer"
              src={server.origin + route}
              onLoad={loaded}
            />
          </div>
        </div>
      </section>
    </dialog>
  );
}

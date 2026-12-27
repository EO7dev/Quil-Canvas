import {
  useLayoutEffect,
  useRef,
  useState,
  useMemo,
  memo,
  createContext,
  useContext,
  type ReactNode,
} from "react";
import type {
  Catalog,
  LiveServer,
  RegisteredCase,
  StudioRuntime,
} from "../../contracts/Quil-Engine-Contract";
import { connectFrame, localRoute } from "../engine/runtime/frame";
import "./artboards.css";

import type { Selection } from "../engine/inspection/live";
import { Outlines } from "./LiveInspector";
import type { LivePaddingController } from "./useLivePadding";

type Link = ReturnType<typeof connectFrame>;
export interface BoardEditor {
  current: Link | null;
  selection: Selection;
  panel: ReactNode;
  actions: ReactNode;
  locked: boolean;
  padding: LivePaddingController;
  release: (active: Link | null) => void;
  observe: (active: Link, next: Selection) => void;
  pick: (active: Link, board: Board, x: number, y: number) => void;
}
const Editing = createContext<BoardEditor | null>(null);
export type Board = { route: string; width: number; scenario?: RegisteredCase };
type Host = { server: LiveServer; api: StudioRuntime };
type Props = Host & {
  editor: BoardEditor;
  catalog: Catalog;
  current: string;
  paths: string[];
  cases: RegisteredCase[];
  close: () => void;
  open: (route: string, width: number) => void;
  blocked: boolean;
};
function concrete(path: unknown): path is string {
  return (
    localRoute(path) &&
    !/[?*\[\]]|(?:^|\/):/.test(path) &&
    !/#(?!\/)/.test(path)
  );
}
// The local runtime serializes authorization with other commands. Queue
// only this read, never the scenario activation itself. Discard retired work.
const authorizations = new WeakMap<StudioRuntime, Promise<void>>();
function authorize(
  api: StudioRuntime,
  server: LiveServer,
  item: RegisteredCase,
  valid: () => boolean,
) {
  const prior = authorizations.get(api) ?? Promise.resolve();
  const permit = prior.then(async () => {
    for (const wait of [0, 80, 200, 450]) {
      if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
      if (!valid()) return false;
      const reply = await api.authorizeCase?.(
        server.session,
        item.id,
        "artboard",
      );
      if (reply?.ok) return valid() && reply.value === item.version;
      if (reply?.error.code !== "BUSY" || !reply.error.retryable) return false;
    }
    return false;
  });
  authorizations.set(
    api,
    permit.then(
      () => {},
      () => {},
    ),
  );
  return permit;
}
const widths = [1280, 768, 390];
const heightFor = (width: number) => (width === 390 ? 844 : 800);

function BoardFrame({
  board,
  server,
  api,
  open,
}: Host & { board: Board; open: Props["open"] }) {
  const { route, width, scenario } = board;
  const editor = useContext(Editing)!;
  const latest = useRef(editor);
  latest.current = editor;
  const [status, setStatus] = useState("Loading");
  const [attempt, retry] = useState(0);
  const [mounted, mount] = useState(false);
  const bridge = useRef<ReturnType<typeof connectFrame> | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const deadline = useRef(0);
  const pane = useRef<HTMLDivElement>(null);
  const [scale, resize] = useState(0);
  const failed = [
    "No response",
    "App error",
    "Route changed",
    "State unavailable",
  ].includes(status);
  function retire() {
    if (bridge.current) latest.current.release(bridge.current);
    bridge.current?.dispose();
    bridge.current = null;
  }
  function refuse(reason: string) {
    retire();
    clearInterval(timer.current);
    mount(false);
    setStatus(reason);
  }
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      resize(
        Math.min(
          entry.contentRect.width / width,
          entry.contentRect.height / heightFor(width),
        ),
      );
    });
    observer.observe(pane.current!);
    return () => observer.disconnect();
  }, [width]);
  // Only settled, visible rows launch. Each mount needs its own fresh
  // authorization and rendered evidence before a scenario becomes editable.
  useLayoutEffect(() => {
    setStatus("Loading");
    const delay = setTimeout(
      () => {
        mount(true);
        deadline.current = Date.now() + 12000;
        timer.current = window.setInterval(() => {
          if (bridge.current?.expired() || Date.now() > deadline.current)
            refuse("No response");
        }, 500);
      },
      attempt ? 0 : 120,
    );
    return () => {
      clearTimeout(delay);
      clearInterval(timer.current);
      retire();
    };
  }, [attempt]);
  function loaded(el: HTMLIFrameElement) {
    if (bridge.current) {
      refuse("Route changed");
      return;
    }
    if (!el.contentWindow) return;
    let instance: string | undefined,
      started = false,
      checking = false,
      nextCheck = 0;
    const active = connectFrame(
      server,
      el.contentWindow,
      (next) => {
        if (active !== bridge.current) return;
        if (next.route !== route || next.state === "failed") {
          refuse(next.route !== route ? "Route changed" : "App error");
          return;
        }
        if (
          started &&
          (instance !== next.routeInstance || next.state !== "live")
        ) {
          refuse("State unavailable");
          return;
        }
        instance = next.routeInstance;
        if (next.state !== "live") {
          if (!Number.isFinite(deadline.current))
            deadline.current = Date.now() + 12000;
          setStatus(next.state === "rebuilding" ? "Updating" : "Loading");
          return;
        }
        if (!scenario) {
          deadline.current = Infinity;
          setStatus("Live");
          return;
        }
        if (!started) {
          started = true;
          setStatus("Checking state…");
          void show(scenario);
        } else if (!checking && nextCheck && Date.now() >= nextCheck) {
          checking = true;
          void active.inspection
            .scenario("verify_scenario", scenario)
            .then((result) => {
              if (active !== bridge.current) return;
              if (!result.ok) refuse("State unavailable");
              checking = false;
              nextCheck = Date.now() + 1500;
            })
            .catch(() => {
              if (active === bridge.current) refuse("State unavailable");
            });
        }
      },
      (next) => {
        if (bridge.current === active) latest.current.observe(active, next);
      },
    );
    bridge.current = active;
    async function show(item: RegisteredCase) {
      const valid = () => bridge.current === active && !active.expired();

      try {
        const configured = await active.inspection.configure([item]);
        if (!valid() || !configured.ok || configured.value !== "idle")
          throw Error();
        if (!(await authorize(api, server, item, valid)) || !valid())
          throw Error();
        const result = await active.inspection.scenario(
          "activate_scenario",
          item,
        );
        if (!valid() || !result.ok)
          throw Error(result.ok ? "retired" : result.error.code);
        deadline.current = Infinity;
        nextCheck = Date.now() + 1500;
        setStatus("Live");
      } catch {
        if (active === bridge.current) refuse("State unavailable");
      }
    }
  }
  const height = heightFor(width);
  const selected = !!bridge.current && editor.current === bridge.current;
  function pick(x: number, y: number) {
    const active = bridge.current;
    if (!active || editor.locked || status !== "Live" || active.expired())
      return;
    editor.pick(active, board, x, y);
  }
  return (
    <article
      className="board"
      data-editing={selected}
      aria-label={
        route + " · " + width + " · " + (scenario?.label ?? "Default")
      }
    >
      <div className="board-caption">
        <strong title={route}>{route}</strong>
        <span>{width} px</span>
        <small>{scenario?.label ?? "Default"}</small>
        {failed ? (
          <button onClick={() => retry((n) => n + 1)}>Retry</button>
        ) : scenario ? (
          status === "Live" && <small>Shown</small>
        ) : (
          <button
            disabled={editor.locked || status !== "Live"}
            onClick={() => open(route, width)}
          >
            Open
          </button>
        )}
      </div>
      <div className="board-pane" ref={pane}>
        {mounted && (
          <iframe
            inert
            key={attempt}
            title={
              "Artboard " +
              route +
              " " +
              width +
              " " +
              (scenario?.label ?? "Default")
            }
            sandbox="allow-scripts allow-same-origin"
            referrerPolicy="no-referrer"
            tabIndex={-1}
            style={{
              width,
              height,
              visibility: status === "Live" ? "visible" : "hidden",
              transform: "translate(-50%, -50%) scale(" + scale + ")",
            }}
            src={server.origin + route}
            onLoad={(e) => loaded(e.currentTarget)}
          />
        )}
        {status === "Live" && scale > 0 && (
          <div
            className="board-target"
            style={{ width: width * scale, height: height * scale }}
          >
            <button
              className="board-pick"
              aria-label={"Edit " + route + " at " + width + " px"}
              disabled={editor.locked}
              onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect();
                if (!rect.width || !rect.height) return;
                pick(
                  event.detail
                    ? ((event.clientX - rect.left) * width) / rect.width
                    : width / 2,
                  event.detail
                    ? ((event.clientY - rect.top) * height) / rect.height
                    : height / 2,
                );
              }}
            />
            {selected && (
              <Outlines
                value={editor.selection}
                padding={editor.padding}
                zoom={scale}
                onPoint={pick}
              />
            )}
          </div>
        )}
      </div>
      {status !== "Live" && <div className="board-note">{status}</div>}
    </article>
  );
}

function Grid({
  boards,
  server,
  api,
  open,
}: { boards: Board[]; open: Props["open"] } & Host) {
  const editor = useContext(Editing)!;
  const pane = useRef<HTMLDivElement>(null);
  const [size, measure] = useState({ top: 0, w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = pane.current!;
    let raf = 0;
    function update() {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() =>
        measure({
          top: Math.max(0, el.scrollTop),
          w: el.clientWidth,
          h: el.clientHeight,
        }),
      );
    }
    const observer = new ResizeObserver(update);
    observer.observe(el);
    el.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      observer.disconnect();
      el.removeEventListener("scroll", update);
      cancelAnimationFrame(raf);
    };
  }, []);
  // Freeze window membership while the host owns a draft or save.
  const stable = useRef(size);
  if (!editor.locked) stable.current = size;
  const windowSize = stable.current;
  const cols = windowSize.w >= 680 ? 2 : 1;
  // At most two complete rows and a partial row, even on tall displays.
  const row = Math.max(320, Math.ceil(windowSize.h / 2));
  const first = Math.floor(windowSize.top / row) * cols;
  const end = Math.ceil((windowSize.top + windowSize.h) / row) * cols;
  return (
    <div
      ref={pane}
      className="board-scroll"
      style={{ overflow: editor.locked ? "hidden" : "auto" }}
      tabIndex={0}
      aria-label="Visible artboards"
    >
      <div
        style={{
          height: Math.ceil(boards.length / cols) * row,
          position: "relative",
        }}
      >
        {size.w > 0 &&
          boards.slice(first, end).map((board, i) => {
            const index = first + i;
            return (
              <div
                className="board-slot"
                key={JSON.stringify([
                  board.route,
                  board.width,
                  board.scenario?.id,
                  board.scenario?.version,
                ])}
                style={{
                  top: Math.floor(index / cols) * row,
                  left: ((index % cols) * 100) / cols + "%",
                  width: 100 / cols + "%",
                  height: row,
                }}
              >
                <BoardFrame {...{ board, api, server, open }} />
              </div>
            );
          })}
      </div>
    </div>
  );
}

// Heartbeats from the edit frame must not rebuild a large route list.
const Routes = memo(function Routes({
  routes,
  route,
  onSelect,
}: {
  routes: string[];
  route: string;
  onSelect: (r: string) => void;
}) {
  return (
    <div className="routes">
      <b>Routes</b>
      {routes.map((r) => (
        <button key={r} aria-pressed={route === r} onClick={() => onSelect(r)}>
          {r}
        </button>
      ))}
    </div>
  );
});

export function Artboards({
  editor,
  catalog,
  current,
  paths,
  cases,
  server,
  api,
  blocked,
  open,
  close,
}: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const el = modal.current!;
    el.showModal();
    return () => el.close();
  }, []);
  const [chosen, choose] = useState(current),
    [compare, pin] = useState(""),
    [filter, select] = useState("*");
  const extras = JSON.stringify(
    [
      current,
      ...paths,
      ...cases.filter((c) => !c.stale).map((c) => c.route),
    ].filter(concrete),
  );
  const routes = useMemo(
    () => [
      ...new Set<string>([
        ...JSON.parse(extras),
        ...catalog.pages.map((p) => p.pattern).filter(concrete),
      ]),
    ],
    [extras, catalog],
  );
  const onSelect = useMemo(
    () => (r: string) => {
      choose(r);
      select("*");
      pin((prev) => (prev === r ? "" : prev));
    },
    [],
  );
  const route = routes.includes(chosen) ? chosen : "";
  const other = compare !== route && routes.includes(compare) ? compare : "";
  const states = cases.filter((s) => s.kind && !s.stale && s.route === route);
  const mode = states.some((s) => s.id === filter)
    ? filter
    : filter === "*"
      ? filter
      : "";
  const missing = filter !== "" && mode === "";
  const boards: Board[] = [];
  if (route && !missing)
    for (const scenario of mode === "*"
      ? [undefined, ...states]
      : [states.find((s) => s.id === mode)]) {
      for (const width of widths) {
        boards.push({ route, width, scenario });
        if (other && !scenario) boards.push({ route: other, width });
      }
    }
  return (
    <Editing.Provider value={editor}>
      <dialog
        ref={modal}
        className="boards"
        aria-label="Artboards"
        onCancel={(e) => {
          e.preventDefault();
          if (!editor.locked) close();
        }}
      >
        <div className="board-tools">
          <b>Artboards</b>
          <select
            disabled={editor.locked}
            aria-label="Artboard state"
            value={filter}
            onChange={(e) => select(e.target.value)}
          >
            {missing && (
              <option value={filter} disabled>
                State unavailable
              </option>
            )}
            <option value="">Default</option>
            <option value="*">All states</option>
            {states.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Compare route"
            disabled={editor.locked || (!!mode && mode !== "*")}
            value={other}
            onChange={(e) => pin(e.target.value)}
          >
            <option value="">Compare route</option>
            {routes
              .filter((r) => r !== route)
              .map((r) => (
                <option key={r}>{r}</option>
              ))}
          </select>
          <span>{boards.length} views</span>
          {editor.actions}
          <button disabled={editor.locked} onClick={close}>
            Back to preview
          </button>
        </div>
        <div className="board-body">
          {editor.panel ? (
            <div className="board-inspector">
              <button
                disabled={editor.locked}
                onClick={() => editor.release(editor.current)}
              >
                ← Routes
              </button>
              {editor.panel}
            </div>
          ) : (
            <div className="board-routes" inert={editor.locked}>
              <Routes {...{ routes, route, onSelect }} />
            </div>
          )}
          {blocked ? (
            <p role="status">
              Waiting for the project and preview to reconnect.
            </p>
          ) : !route ? (
            <p>Select a route or open a concrete path in Preview first.</p>
          ) : missing ? (
            <p role="alert">
              This state is stale or unavailable. Choose a different state.
            </p>
          ) : (
            <Grid
              key={JSON.stringify([
                server.session,
                catalog.generation,
                route,
                other,
                mode,
                states.map((s) => [s.id, s.version]),
              ])}
              {...{ boards, server, api, open }}
            />
          )}
        </div>
      </dialog>
    </Editing.Provider>
  );
}

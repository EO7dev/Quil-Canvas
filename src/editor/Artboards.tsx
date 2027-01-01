import { mountedPath } from "../engine/runtime/mounted";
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
import { Top, Icon, Tools, Sheet, Brief, type Tool } from "./Workspace";
import {
  PanelLeftClose,
  PanelRightClose,
  PanelLeftOpen,
  PanelRightOpen,
  Search,
  MousePointer2,
  Minus,
  Plus,
  Maximize,
  Layers,
  X,
  Sparkles,
  FileText,
  Monitor,
  Tablet,
  Smartphone,
  Maximize2,
  Minimize2,
} from "lucide-react";
const ToolContext = createContext<Tool>("Select");
const ZoomContext = createContext(1);

import type { Selection } from "../engine/inspection/live";
import { Outlines } from "./LiveInspector";
import type { LivePaddingController } from "./useLivePadding";

type Link = ReturnType<typeof connectFrame>;
export interface BoardEditor {
  next: boolean;
  globals?:()=>void;
  globalBoard?: (link:Link,board:Board,ready:boolean)=>void;
  current: Link | null;
  activeRoute?: string;
  acknowledgement: ReactNode;
  canDraft: boolean;
  selectAncestor: (id: string) => void;
  selection: Selection;
  panel: ReactNode;
  actions: ReactNode;
  locked: boolean;
  padding: LivePaddingController;
  reconnect: (previous: Link, next: Link) => void;
  release: (active: Link | null) => void;
  observe: (active: Link, next: Selection) => void;
  pick: (active: Link, board: Board, x: number, y: number) => Promise<void>;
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
const Viewport = createContext({ width: 0, focus: (_width: number) => {} });
const device = (width: number) =>
  width === 390 ? "Mobile" : width === 768 ? "Tablet" : "Desktop";

const heightFor = (width: number) => (width === 390 ? 844 : 800);

function BoardFrame({
  board,
  server,
  api,
  open,
}: Host & { board: Board; open: Props["open"] }) {
  const { route, width, scenario } = board;
  const viewport = useContext(Viewport);
  const Device = width === 390 ? Smartphone : width === 768 ? Tablet : Monitor;
  const editor = useContext(Editing)!;
  const tool = useContext(ToolContext);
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
    if (bridge.current) latest.current.globalBoard?.(bridge.current,board,false);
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
          Math.floor(entry.contentRect.width) / width,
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
        deadline.current = Date.now() + (latest.current.next ? 30000 : 12000);
        timer.current = window.setInterval(() => {
          const expired = bridge.current?.expired();
          // A Next navigation can spend several seconds in the compiler after
          // pagehide. Hide hit testing until the replacement proves liveness.
          // Keep the frame mounted, without replaying a scenario or a write.
          if (expired && latest.current.next && !scenario) {
            if (!Number.isFinite(deadline.current)) {
              deadline.current = Date.now() + 20000;
              latest.current.globalBoard?.(bridge.current!, board, false);
              setStatus("Updating");
            }
          } else if (expired) return refuse("No response");
          if (Date.now() > deadline.current) refuse("No response");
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
    const previous = bridge.current;
    if (previous && scenario) return refuse("State unavailable");
    if (!el.contentWindow) return refuse("No response");
    if (previous) {
      latest.current.globalBoard?.(previous,board,false);
      previous.dispose();
      deadline.current = Date.now() + 20000;
      setStatus("Updating");
    }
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
          latest.current.globalBoard?.(active,board,false);
          if (!Number.isFinite(deadline.current))
            deadline.current = Date.now() + (latest.current.next ? 20000 : 12000);
          setStatus(next.state === "rebuilding" ? "Updating" : "Loading");
          return;
        }
        if (!scenario) {
          deadline.current = Infinity;
          latest.current.globalBoard?.(active,board,true);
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
    if (previous) latest.current.reconnect(previous, active);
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
  async function pick(x: number, y: number) {
    const active = bridge.current;
    if (!active || editor.locked || status !== "Live" || active.expired())
      return;
    // Keep the lock local to the canvas dialog while the guest resolves
    // the hit. Avoid toggling every inspector control twice per click.
    const dialog = pane.current?.closest("dialog");
    const button = pane.current?.querySelector<HTMLButtonElement>(".board-pick");
    if (!dialog || dialog.hasAttribute("aria-busy")) return;
    // Changing inert here invalidates focus and hit testing on the entire
    // dialog. Block competing actions only until this request settles.
    const lock = new AbortController();
    const block = (event: Event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    for (const type of ["click", "keydown", "pointerdown", "beforeinput", "submit", "cancel"])
      dialog.addEventListener(type, block, { capture: true, signal: lock.signal });
    dialog.setAttribute("aria-busy", "true");
    if (button) button.disabled = true;
    try {
      await editor.pick(active, board, x, y);
    } finally {
      lock.abort();
      dialog.removeAttribute("aria-busy");
      if (button?.isConnected) button.disabled = latest.current.locked;
    }
  }
  return (
    <article
      className="board"
      data-editing={selected}
      data-verified={
        selected &&
        !editor.locked &&
        !editor.selection.lost &&
        !!editor.padding.owner &&
        editor.selection.observation?.target.instance ===
          editor.padding.owner &&
        editor.padding.result?.state === "verified" &&
        editor.padding.result.verification === "matched"
      }
      aria-label={
        route + " · " + width + " · " + (scenario?.label ?? "Default")
      }
    >
      <div className="board-caption">
        <Device />
        <strong title={route}>{route}</strong>
        <span>{width} px</span>
        <small>{scenario?.label ?? "Default"}</small>
        <Icon
          name={viewport.width ? "Show all sizes" : "Focus " + device(width)}
          disabled={editor.locked}
          action={() => viewport.focus(viewport.width ? 0 : width)}
        >
          {viewport.width ? <Minimize2 /> : <Maximize2 />}
        </Icon>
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
            inert={tool !== "Interact" || editor.locked}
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
            tabIndex={tool === "Interact" ? 0 : -1}
            style={{
              width,
              height,
              pointerEvents:
                tool === "Interact" && !editor.locked ? "auto" : "none",
              visibility: status === "Live" ? "visible" : "hidden",
              transform: "translate(-50%, -50%) scale(" + scale + ")",
            }}
            src={server.origin + route}
            onLoad={(e) => loaded(e.currentTarget)}
          />
        )}
        {status === "Live" && scale > 0 && tool === "Select" && (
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
  setZoom,
  server,
  api,
  open,
}: {
  setZoom: (zoom: number) => void;
  boards: Board[];
  open: Props["open"];
} & Host) {
  const editor = useContext(Editing)!;
  const pane = useRef<HTMLDivElement>(null);
  const [size, measure] = useState({ top: 0, w: 0, h: 0, compact: false });
  const factor = useContext(ZoomContext);
  const centered = boards.length === 1;
  useLayoutEffect(() => {
    const el = pane.current!;
    let raf = 0;
    function update() {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const top = Math.max(0, el.scrollTop), w = el.clientWidth,
          compact = innerWidth <= 900, h = el.clientHeight;
        // Native scrolling needs React only when the visible row range changes.
        const row = Math.max(320, Math.ceil(h * factor / 2));
        measure(old => old.w === w && old.h === h && old.compact === compact &&
          (centered || (Math.floor(old.top / row) === Math.floor(top / row) &&
          Math.ceil((old.top + h) / row) === Math.ceil((top + h) / row)))
          ? old : {top,w,h,compact});
      });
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
  }, [factor, centered]);
  // Freeze window membership while the host owns a draft or save.
  const stable = useRef(size);
  if (!editor.locked) stable.current = size;
  const windowSize = stable.current;
  const viewport = useContext(Viewport);
  // Preserve the mounted board when the width filter changes. Release other
  // views through their ordinary disposal path, never during a locked edit.
  useLayoutEffect(() => {
    const el = pane.current!;
    el.scrollTo(0, 0);
    measure((s) => ({ ...s, top: 0 }));
  }, [viewport.width, boards.length]);
  const anchor = useRef<{
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  useLayoutEffect(() => {
    const el = pane.current!;
    const a = anchor.current;
    if (a) {
      el.scrollTo(a.left * factor - a.x, a.top * factor - a.y);
      anchor.current = null;
    }
    function wheel(e: WheelEvent) {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      if (editor.locked) return;
      const next = Math.min(
        3,
        Math.max(
          1,
          Math.round(factor * Math.exp(-e.deltaY * 0.002) * 100) / 100,
        ),
      );
      if (next === factor) return;
      const rect = el.getBoundingClientRect();
      const x = e.clientX - rect.left,
        y = e.clientY - rect.top;
      anchor.current = {
        x,
        y,
        left: (el.scrollLeft + x) / factor,
        top: (el.scrollTop + y) / factor,
      };
      setZoom(next);
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [factor, editor.locked, setZoom]);
  const tool = useContext(ToolContext);
  const drag = useRef<{
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const cols = !centered && !windowSize.compact && windowSize.w >= 680 ? 2 : 1;
  // At most two complete rows and a partial row, even on tall displays.
  const row = Math.max(
    320,
    centered
      ? Math.ceil(Math.max(280, windowSize.h - 76) * factor)
      : Math.ceil((windowSize.h * factor) / 2),
  );
  const first = Math.floor(windowSize.top / row) * cols;
  const end = Math.ceil((windowSize.top + windowSize.h) / row) * cols;
  return (
    <div
      ref={pane}
      className="board-scroll"
      data-tool={tool}
      onPointerDown={(e) => {
        if (
          tool === "Pan" &&
          !editor.locked &&
          !(e.target as HTMLElement).closest("button")
        ) {
          const el = e.currentTarget;
          drag.current = {
            x: e.clientX,
            y: e.clientY,
            left: el.scrollLeft,
            top: el.scrollTop,
          };
          el.setPointerCapture(e.pointerId);
        }
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d)
          e.currentTarget.scrollTo(
            d.left + d.x - e.clientX,
            d.top + d.y - e.clientY,
          );
      }}
      onLostPointerCapture={() => (drag.current = null)}
      style={{ overflow: editor.locked ? "hidden" : "auto" }}
      tabIndex={0}
      aria-label="Visible artboards"
    >
      <div
        style={{
          width: factor * 100 + "%",
          height: Math.ceil(boards.length / cols) * row + 76,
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
      {!routes.length && <p role="status">No matching pages</p>}
      {routes.map((r) => (
        <button key={r} aria-pressed={route === r} onClick={() => onSelect(r)}>
          <FileText />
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
  const [tool, setTool] = useState<Tool>("Select"),
    [zoom, setZoom] = useState(1),
    [left, leftOpen] = useState(innerWidth > 900),
    [right, rightOpen] = useState(innerWidth > 900),
    [viewport, focus] = useState(0),
    [search, query] = useState(""),
    [layer, tab] = useState(false),
    [sheet, show] = useState("");
  const picked = editor.selection.observation;
  const [draftTarget, jump] = useState<string>();
  useLayoutEffect(() => {
    if (!draftTarget) return;
    jump(undefined);
    if (editor.locked || picked?.target.instance !== draftTarget) return;
    const draft =
      modal.current?.querySelector<HTMLDetailsElement>(".hybrid-draft");
    if (draft) {
      draft.open = true;
      draft.querySelector("summary")?.focus();
      draft.scrollIntoView({ block: "nearest" });
    }
  }, [draftTarget, editor.locked, picked]);
  useLayoutEffect(() => {
    if (editor.current) {
      rightOpen(true);
      if (innerWidth <= 900) leftOpen(false);
    }
  }, [editor.current]);
  function chooseTool(next: Tool) {
    if (editor.locked) return;
    if (next === "Interact") editor.release(editor.current);
    setTool(next);
  }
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
        ...catalog.pages.map((p) => p.pattern && mountedPath(server,p.pattern)).filter(concrete),
      ]),
    ],
    [extras, catalog, server],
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

  const states = cases.filter((s) => s.kind && !s.stale && s.route === route);
  const mode = states.some((s) => s.id === filter)
    ? filter
    : filter === "*"
      ? filter
      : "";
  const missing = filter !== "" && mode === "";
  const singleState = !!mode && mode !== "*";
  const other =
    routes.includes(compare) && (compare !== route || singleState)
      ? compare
      : "";
  const boards: Board[] = [];
  if (route && !missing)
    for (const scenario of mode === "*"
      ? [undefined, ...states]
      : [states.find((s) => s.id === mode)]) {
      for (const width of viewport ? [viewport] : widths) {
        boards.push({ route, width, scenario });
        if (other && (!scenario || singleState))
          boards.push({ route: other, width });
      }
    }
  return (
    <Editing.Provider value={editor}>
      <dialog
        ref={modal}
        className="boards"
        onKeyDown={(e) => {
          if (
            sheet ||
            e.ctrlKey ||
            e.metaKey ||
            e.altKey ||
            (e.target as HTMLElement).closest("input,select,textarea")
          )
            return;
          const key = e.key.toLowerCase();
          if (key === "v") chooseTool("Select");
          if (key === "i") chooseTool("Interact");
          if (key === "h") chooseTool("Pan");
        }}
        aria-label="Artboards"
        onCancel={(e) => {
          e.preventDefault();
          if (!editor.locked) close();
        }}
      >
        <div className="quil qlive">
          <Top globals={editor.globals}
            code={{
              api, session: server.session,
              route: (path, state, version) => {
                if (editor.locked || !routes.includes(path)) return;
                if (path !== route) onSelect(path);
                if (state && cases.some(c => !c.stale && c.route === path &&
                    c.id === state && c.version === version)) select(state);
              },
            }}
            name={catalog.label}
            offline={blocked}
            connected
            preview={false}
            locked={editor.locked}
            change={(p) => {
              if (p) close();
            }}
            projects={() => show("Project")}
            settings={() => show("Settings")}
            agent={() => show("Agent")}
            status={
              blocked
                ? "Reconnecting…"
                : editor.padding.locked
                  ? editor.padding.status
                  : editor.acknowledgement
            }
          />
          <div className="qbody">
            {left && (
              <div className="qleft">
                <div className="qtabs">
                  <button aria-pressed={!layer} onClick={() => tab(false)}>
                    Pages
                  </button>
                  <button aria-pressed={layer} onClick={() => tab(true)}>
                    Layers
                  </button>
                  <Icon
                    name="Collapse navigation"
                    action={() => leftOpen(false)}
                  >
                    <PanelLeftClose />
                  </Icon>
                </div>
                {layer ? (
                  <div className="qnavlist">
                    {picked ? (
                      <>
                        {[...picked.ancestors].reverse().map((a, i) => (
                          <button
                            disabled={editor.locked}
                            key={a.instance}
                            style={{ paddingLeft: Math.min(62, 10 + i * 9) }}
                            onClick={() => editor.selectAncestor(a.instance)}
                          >
                            <Layers />
                            {a.layer ?? a.tag}
                          </button>
                        ))}
                        <strong>{picked.layer ?? picked.tag}</strong>
                      </>
                    ) : (
                      <div className="qblank">
                        Select an element to see its ancestors.
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <label className="qsearch">
                      <Search />
                      <input
                        placeholder="Search pages"
                        value={search}
                        onChange={(e) => query(e.target.value)}
                      />
                    </label>
                    <div className="board-routes" inert={editor.locked}>
                      <Routes
                        routes={routes.filter((r) =>
                          r.toLowerCase().includes(search.toLowerCase()),
                        )}
                        route={route}
                        onSelect={onSelect}
                      />
                    </div>
                    {!!states.length && (
                      <div className="qnavlist">
                        <strong>States</strong>
                        {states.map((s) => (
                          <button
                            key={s.id}
                            disabled={editor.locked}
                            aria-pressed={s.id === filter}
                            onClick={() => select(s.id)}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}
            <div className="qcenter qboardcenter">
              <div className="board-tools">
                {!left && (
                  <Icon
                    name="Open navigation"
                    action={() => {
                      leftOpen(true);
                      if (innerWidth <= 900) rightOpen(false);
                    }}
                  >
                    <PanelLeftOpen />
                  </Icon>
                )}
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
                  aria-label="Viewport filter"
                  value={viewport}
                  disabled={editor.locked}
                  onChange={(e) => {
                    focus(+e.target.value);
                    setZoom(1);
                  }}
                >
                  <option value={0}>All sizes</option>
                  {widths.map((w) => (
                    <option key={w} value={w}>
                      {device(w)} · {w}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Compare route"
                  disabled={editor.locked}
                  value={other}
                  onChange={(e) => pin(e.target.value)}
                >
                  <option value="">Compare route</option>
                  {routes
                    .filter((r) => r !== route || singleState)
                    .map((r) => (
                      <option key={r} value={r}>
                        {r === route ? "Default · " + r : r}
                      </option>
                    ))}
                </select>
                <span>
                  {boards.length} {boards.length === 1 ? "view" : "views"}
                </span>
                {editor.actions}
                <Icon
                  name="Zoom out"
                  disabled={editor.locked || zoom <= 1}
                  action={() => setZoom(Math.max(1, zoom - 0.25))}
                >
                  <Minus />
                </Icon>
                <button disabled={editor.locked} onClick={() => setZoom(1)}>
                  {Math.round(zoom * 100)}%
                </button>
                <Icon
                  name="Zoom in"
                  disabled={editor.locked || zoom >= 3}
                  action={() => setZoom(Math.min(3, zoom + 0.25))}
                >
                  <Plus />
                </Icon>
                {!right && (
                  <Icon
                    name="Open properties"
                    action={() => {
                      rightOpen(true);
                      if (innerWidth <= 900) leftOpen(false);
                    }}
                  >
                    <PanelRightOpen />
                  </Icon>
                )}
              </div>
              <ToolContext.Provider value={tool}>
                <Viewport.Provider
                  value={{
                    width: viewport,
                    focus: (w) => {
                      focus(w);
                      setZoom(1);
                    },
                  }}
                >
                  <ZoomContext.Provider value={zoom}>
                    {!route ? (
                      <p>
                        Select a route or open a concrete path in Preview first.
                      </p>
                    ) : missing ? (
                      <p role="alert">
                        This state is stale or unavailable. Choose a different
                        state.
                      </p>
                    ) : (
                      <Grid
                        key={JSON.stringify([
                          server.session,
                          catalog.id,
                          route,
                          mode,
                        ])}
                        {...{ boards, server, api, open, setZoom }}
                      />
                    )}
                  </ZoomContext.Provider>
                </Viewport.Provider>
              </ToolContext.Provider>
              <Tools
                history={false}
                tool={tool}
                choose={chooseTool}
                locked={editor.locked}
              >
                <Icon
                  name="Reset zoom"
                  action={() => setZoom(1)}
                  disabled={editor.locked}
                >
                  <Maximize />
                </Icon>
              </Tools>
            </div>
            {right && (
              <div className="qright board-inspector">
                <div className="qbetween qprop">
                  <strong>Properties</strong>
                  {editor.current && (
                    <Icon
                      name="Clear selection"
                      disabled={editor.locked}
                      action={() => editor.release(editor.current)}
                    >
                      <X />
                    </Icon>
                  )}
                  <Icon
                    name="Collapse properties"
                    disabled={editor.locked}
                    action={() => rightOpen(false)}
                  >
                    <PanelRightClose />
                  </Icon>
                </div>
                {editor.panel ? (
                  <>
                    {picked && (
                      <div className="qselected">
                        <Layers />
                        <strong>{picked.layer ?? picked.tag}</strong>
                      </div>
                    )}
                    {editor.panel}
                  </>
                ) : (
                  <div className="qblank">
                    <MousePointer2 />
                    Click text or a card on an artboard. Choose a property, then Adjust live to preview it. Apply saves to code.
                  </div>
                )}
              </div>
            )}
          </div>
          {sheet === "Agent" ? (
            <Brief
              key={picked?.target.instance ?? route}
              close={() => show("")}
              context={
                catalog.label +
                " · " +
                (editor.activeRoute ?? route) +
                " · " +
                (picked?.tag ?? "Page") +
                " · " +
                (picked?.context.scenario ?? "Default")
              }
            >
              {editor.canDraft && picked ? (
                <button
                  disabled={editor.locked}
                  onClick={() => {
                    show("");
                    rightOpen(true);
                    if (innerWidth <= 900) leftOpen(false);
                    jump(picked.target.instance);
                  }}
                >
                  <Sparkles />
                  Open hybrid draft for this element
                </button>
              ) : (
                <small>
                  Select an editable element in Default to review available
                  hybrid changes.
                </small>
              )}
            </Brief>
          ) : (
            sheet && (
              <Sheet title={sheet} close={() => show("")}>
                {sheet === "Project" ? (
                  <>
                    {catalog.label}
                    <small>
                      Return to Preview and stop the current session to choose
                      another project.
                    </small>
                    <button disabled={editor.locked} onClick={close}>
                      Return to Preview
                    </button>
                  </>
                ) : (
                  <>
                    <label>
                      Canvas scale
                      <select
                        disabled={editor.locked}
                        value={zoom}
                        onChange={(e) => setZoom(+e.target.value)}
                      >
                        {zoom % 0.25 !== 0 && (
                          <option value={zoom}>
                            {Math.round(zoom * 100)}%
                          </option>
                        )}
                        {Array.from({ length: 9 }, (_, i) => (
                          <option key={i} value={1 + i / 4}>
                            {100 + i * 25}%
                          </option>
                        ))}
                      </select>
                    </label>
                    <small>V Select · I Interact · H Pan</small>
                  </>
                )}
              </Sheet>
            )
          )}
        </div>
      </dialog>
    </Editing.Provider>
  );
}

import {
  useLayoutEffect,
  useState,
  useEffect,
  useRef,
  type CSSProperties,
  type PointerEvent,
} from "react";
import {
  PanelsTopLeft,
  Search,
  ChevronDown,
  ChevronRight,
  Monitor,
  Smartphone,
  Tablet,
  PanelLeftClose,
  PanelRightClose,
  PanelLeftOpen,
  PanelRightOpen,
  Keyboard,
  Layers,
  SplitSquareHorizontal,
  Maximize,
  Minus,
  Plus,
  Check,
  CreditCard,
  LayoutDashboard,
  ArrowLeftRight,
  Settings,
  Send,
  ChartNoAxesColumn,
  Frame,
  Type,
  Radius,
  Blend,
  Eye,
  EyeOff,
  SquareDashed,
  Code2,
  RotateCcw,
  CloudCheck,
  FolderOpen,
  MousePointer2,
  Sparkles,
  X,
  CircleHelp,
  Rows3,
  ArrowUpRight,
} from "lucide-react";
import {
  Orbit,
  pages,
  states,
  widths,
  devices,
  base,
  type Model,
} from "./Orbit";
import {
  Top,
  Tools,
  Icon,
  Section,
  Brief,
  Sheet,
  type Tool,
} from "./Workspace";

const pageIcons = [
  LayoutDashboard,
  ArrowLeftRight,
  CreditCard,
  Send,
  ChartNoAxesColumn,
  Settings,
];
const screens = [Monitor, Tablet, Smartphone];
const layerIcons = [
  CreditCard,
  ChartNoAxesColumn,
  Rows3,
  PanelsTopLeft,
  Type,
  Layers,
];
const layers = Object.keys(base);
type Patch = CSSProperties & { copy?: string };
type Styles = Record<string, Patch>;
type View = { route: number; state: number; device: number };
type Pair = { before: Styles; after: Styles; label: string };
const key = (v: View) => [v.route, v.state, v.device].join("-");
const memory = "quil.orbit.demo.v1";
function load(): Styles {
  try {
    return JSON.parse(sessionStorage.getItem(memory) || "{}");
  } catch {
    return {};
  }
}
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
function Field({
  value,
  prefix,
  label,
  update,
  min = 0,
  max = 1000,
}: {
  value: number;
  prefix: React.ReactNode;
  label: string;
  update: (n: number) => void;
  min?: number;
  max?: number;
}) {
  // Synchronize the displayed value in the same render as history/preview.
  // An effect leaves a frame in which the inspector shows the old value.
  const [field, setField] = useState({ source: value, text: String(value) });
  const v = field.source === value ? field.text : String(value);
  if (field.source !== value) setField({ source: value, text: v });
  const set = (text: string) => setField({ source: value, text });
  return (
    <label className="qfield" title={label}>
      {prefix}
      <input
        aria-label={label}
        type="number"
        min={min}
        max={max}
        value={v}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            e.preventDefault();
            set("" + value);
            e.currentTarget.value = "" + value;
            e.currentTarget.blur();
          }
        }}
        onBlur={(e) => {
          let n = e.target.valueAsNumber;
          set("" + value);
          if (Number.isFinite(n) && n >= min && n <= max && n !== value)
            update(n);
        }}
      />
    </label>
  );
}
export function Demo() {
  const [route, setRoute] = useState(0),
    [state, setState] = useState(0),
    [device, setDevice] = useState(innerWidth < 680 ? 2 : 0),
    [comparison, compare] = useState<View | null>(null),
    [second, pick] = useState(false);
  const [tool, setTool] = useState<Tool>("Select"),
    [selected, select] = useState(layers[0]),
    [left, leftOpen] = useState(innerWidth > 900),
    [right, rightOpen] = useState(innerWidth > 900),
    [preview, mode] = useState(false),
    [layersTab, tab] = useState(false),
    [search, query] = useState(""),
    [modal, show] = useState(""),
    [toast, notify] = useState(""),
    [overlay, overlayOpen] = useState(""),
    [scope, wide] = useState(false);
  const [styles, write] = useState<Styles>(load),
    [history, past] = useState<Pair[]>([]),
    [future, ahead] = useState<Pair[]>([]),
    [status, save] = useState("Session"),
    [flash, light] = useState(""),
    [proposal, propose] = useState<CSSProperties | null>(null);
  const [dots, grid] = useState(true),
    [motion, animate] = useState(true);
  const [size, measure] = useState({ w: 900, h: 760 }),
    host = useRef<HTMLDivElement>(null),
    [zoom, scale] = useState(0),
    [pan, move] = useState({ x: 0, y: 0 }),
    [draft, stage] = useState<CSSProperties | null>(null);
  const drag = useRef<null | {
    x: number;
    y: number;
    w: number;
    h: number;
    kind: string;
    dx: number;
    dy: number;
    dir: string;
  }>(null);
  const first = { route, state, device },
    views = comparison && !preview ? [first, comparison] : [first],
    current = views[+second] || first;
  const width = (v: View) => widths[v.device],
    height = (v: View) => (v.device === 2 ? 846 : 758);
  const total =
      views.reduce((n, v) => n + width(v), 0) + (views.length - 1) * 38,
    tall = Math.max(...views.map(height));
  const fit = Math.min(
    (size.w - (preview ? 20 : 68)) / total,
    (size.h - (preview ? 20 : 180)) / tall,
    1.3,
  );
  const z = preview ? Math.max(0.15, fit) : zoom || Math.max(0.12, fit);
  const currentKey = key(current) + ":" + selected;
  const local = styles[currentKey];
  const visual = ({ copy, ...styles }: Patch) => styles;
  const modelFor = (v: View): Model =>
    Object.fromEntries(
      layers.map((l) => [
        l,
        visual({
          ...base[l],
          ...styles["all:" + l],
          ...styles[key(v) + ":" + l],
          ...(key(current) === key(v) && l === selected ? draft : null),
        }),
      ]),
    );
  const style = modelFor(current)[selected] || {};
  const target = scope ? "all:" + selected : currentKey;
  const heading = (v: View) =>
    styles[key(v) + ":Page title"]?.copy ??
    styles["all:Page title"]?.copy ??
    (v.route === 0 ? "Good morning, Alex" : pages[v.route]);
  const title =
    pages[current.route] +
    " / " +
    states[current.state] +
    " / " +
    devices[current.device];
  const visibleLayers = layers.filter(
    (l, i) =>
      i === 3 ||
      i === 4 ||
      (i === 5 && overlay) ||
      (current.state < 2 &&
        ((i === 0 && [0, 2].includes(current.route)) ||
          (i === 1 && [0, 4].includes(current.route)) ||
          (i === 2 && current.route !== 5))),
  );
  useLayoutEffect(() => {
    const area = host.current!;
    function prevent(e: WheelEvent) {
      if (e.ctrlKey || e.metaKey) e.preventDefault();
    }
    area.addEventListener("wheel", prevent, { passive: false });
    const obs = new ResizeObserver(([entry]) =>
      measure({ w: entry.contentRect.width, h: entry.contentRect.height }),
    );
    obs.observe(host.current!);
    return () => {
      obs.disconnect();
      area.removeEventListener("wheel", prevent);
    };
  }, []);
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => notify(""), 2300);
      return () => clearTimeout(t);
    }
  }, [toast]);
  useEffect(() => {
    if (flash) {
      const t = setTimeout(() => light(""), 650);
      return () => clearTimeout(t);
    }
  }, [flash]);
  function openNavigation() {
    leftOpen(true);
    if (innerWidth <= 900) rightOpen(false);
  }
  function openProperties() {
    rightOpen(true);
    if (innerWidth <= 900) leftOpen(false);
  }
  function fitView() {
    scale(0);
    move({ x: 0, y: 0 });
  }
  function cancel() {
    drag.current = null;
    stage(null);
  }
  function clear() {
    cancel();
    select("");
    wide(false);
    overlayOpen("");
    pick(false);
  }
  function go(r: number, s = 0, d = device) {
    clear();
    if (innerWidth <= 900) {
      leftOpen(false);
      rightOpen(false);
    }
    setRoute(r);
    setState(s);
    setDevice(d);
    if (
      comparison &&
      key({ route: r, state: s, device: d }) === key(comparison)
    )
      compare(null);
    fitView();
  }
  function choose(l: string, i = +second) {
    cancel();
    select(l);
    pick(!!i);
    wide(false);
    if (l) openProperties();
  }
  function changeTool(t: Tool) {
    cancel();
    setTool(t);
    if (t === "Interact") {
      select("");
      wide(false);
    }
  }
  function togglePreview(b: boolean) {
    if (b === preview) return;
    if (b && second && comparison) {
      setRoute(current.route);
      setDevice(current.device);
      setState(current.state);
      compare(first);
      pick(false);
    }
    mode(b);
    changeTool(b ? "Interact" : "Select");
    fitView();
  }
  function persist(next: Styles, label: string) {
    write(next);
    try {
      sessionStorage.setItem(memory, JSON.stringify(next));
      save("Saved in tab");
    } catch {
      save("In memory");
    }
    if (!label.startsWith("Updated ")) notify(label);
    light(selected);
  }
  function commit(patch: Patch, label = "Updated " + selected) {
    stage(null);
    if (
      scope &&
      !window.confirm(
        "Change " +
          selected +
          " across all demo routes, states and sizes? Local overrides will stay in place.",
      )
    ) {
      cancel();
      return;
    }
    const next = { ...styles, [target]: { ...styles[target], ...patch } };
    past((h) => [...h.slice(-59), { before: styles, after: next, label }]);
    ahead([]);
    persist(next, label);
    cancel();
  }
  function reset() {
    if (
      scope &&
      !confirm(
        "Reset the shared edits for " + selected + " across all artboards?",
      )
    )
      return;
    cancel();
    const next = { ...styles };
    delete next[target];
    past((h) => [
      ...h,
      { before: styles, after: next, label: "Reset " + selected },
    ]);
    ahead([]);
    persist(next, "Reset " + selected);
  }
  function back(redo = false) {
    if (draft) {
      cancel();
      return;
    }
    let a = (redo ? future : history).at(-1);
    if (!a) return;
    cancel();
    if (redo) {
      ahead((f) => f.slice(0, -1));
      past((h) => [...h, a]);
    } else {
      past((h) => h.slice(0, -1));
      ahead((f) => [...f, a]);
    }
    persist(
      redo ? a.after : a.before,
      (redo ? "Redid · " : "Undid · ") + a.label,
    );
    light("");
  }
  function zoomAt(n: number, x = 0, y = 0) {
    n = clamp(n, 0.12, 2.5);
    move((p) => ({ x: x - ((x - p.x) * n) / z, y: y - ((y - p.y) * n) / z }));
    scale(n);
  }
  function start(e: PointerEvent<HTMLElement>, kind: string, dir = "") {
    if (drag.current) return;
    stage(null);
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget.parentElement!;
    drag.current = {
      kind,
      dir,
      x: e.clientX,
      y: e.clientY,
      w: el.offsetWidth,
      h: el.offsetHeight,
      dx: pan.x,
      dy: pan.y,
    };
    host.current!.setPointerCapture(e.pointerId);
  }
  function dragPatch(e: PointerEvent) {
    const a = drag.current;
    if (!a || a.kind === "pan") return null;
    return {
      ...(a.dir.includes("e")
        ? { width: clamp(Math.round(a.w + (e.clientX - a.x) / z), 285, 550) }
        : {}),
      ...(a.dir.includes("s")
        ? { height: clamp(Math.round(a.h + (e.clientY - a.y) / z), 210, 410) }
        : {}),
    };
  }
  function moving(e: PointerEvent) {
    const a = drag.current;
    if (!a) return;
    if (a.kind === "pan") move({ x: a.dx + e.clientX - a.x, y: a.dy + e.clientY - a.y });
    else stage(dragPatch(e));
  }
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (
        modal ||
        document.querySelector("dialog[open]") ||
        (e.target as HTMLElement)?.closest(
          "input,textarea,select,[contenteditable]",
        )
      )
        return;
      if (e.key === "Escape") {
        if (drag.current || draft) cancel();
        else if (preview) togglePreview(false);
        else select("");
        return;
      }
      if (preview) return;
      if (e.ctrlKey || e.metaKey) {
        if (e.key.toLowerCase() === "z") {
          e.preventDefault();
          back(e.shiftKey);
        }
        return;
      }
      if (drag.current) return;
      const key = e.key.toLowerCase();
      if (key === "v") changeTool("Select");
      if (key === "i") changeTool("Interact");
      if (key === "h") changeTool("Pan");
      if (key === "0") fitView();
      if (key === "?") show("Shortcuts");
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  });
  const fromSize = Number(style.height) || 246;
  const field = (
    p: keyof CSSProperties,
    label: string,
    icon: React.ReactNode,
    min: number,
    max: number,
    fallback = 0,
  ) => (
    <Field
      value={Number(style[p] ?? fallback)}
      label={label}
      prefix={icon}
      min={min}
      max={max}
      update={(n) => commit({ [p]: n })}
    />
  );
  const fill = (prop: "color" | "backgroundColor") => (
    <>
      <label className="qfield qcolor">
        <input
          type="color"
          aria-label={prop === "color" ? "Text color" : "Fill color"}
          value={String(style[prop])}
          onChange={(e) => stage({ [prop]: e.target.value })}
        />
        {String(style[prop]).slice(1).toUpperCase()}
        <ChevronDown />
      </label>
      {draft?.[prop] && (
        <div className="qgroup qconfirm">
          <button onClick={cancel}>Cancel</button>
          <button onClick={() => commit(draft)}>Apply color</button>
        </div>
      )}
    </>
  );
  const Part = layerIcons[layers.indexOf(selected)] || Frame;
  return (
    <div className="quil" data-motion={motion}>
      <Top
        name="Orbit Finance"
        change={togglePreview}
        preview={preview}
        projects={() => show("Projects")}
        settings={() => show("Settings")}
        agent={() => {
          cancel();
          show("Agent");
        }}
        profile={() => show("Settings")}
        status={
          <>
            <CloudCheck />
            {draft ? "Preview" : status}
          </>
        }
      />
      <div className="qbody">
        {!preview && left && (
          <div className="qleft">
            <div className="qtabs">
              <button aria-pressed={!layersTab} onClick={() => tab(false)}>
                Pages
              </button>
              <button aria-pressed={layersTab} onClick={() => tab(true)}>
                Layers
              </button>
              <Icon name="Collapse navigation" action={() => leftOpen(false)}>
                <PanelLeftClose />
              </Icon>
            </div>
            {layersTab ? (
              <div className="qnavlist">
                <strong>{title}</strong>
                {visibleLayers.map((l) => {
                  const G = layerIcons[layers.indexOf(l)];
                  return (
                    <button
                      key={l}
                      aria-pressed={selected === l}
                      onClick={() => {
                        changeTool("Select");
                        choose(l);
                      }}
                    >
                      <G />
                      {l}
                    </button>
                  );
                })}
              </div>
            ) : (
              <>
                <label className="qsearch">
                  <Search />
                  <input
                    placeholder="Search pages"
                    aria-label="Search pages"
                    value={search}
                    onChange={(e) => query(e.target.value)}
                  />
                  {search && (
                    <Icon name="Clear search" action={() => query("")}>
                      <X />
                    </Icon>
                  )}
                </label>
                <div className="qnavlist">
                  {pages.map((p, i) => {
                    const G = pageIcons[i];
                    return p.toLowerCase().includes(search.toLowerCase()) ? (
                      <div key={p}>
                        <button
                          aria-pressed={i === route}
                          onClick={() => go(i)}
                        >
                          <G />
                          {p}
                          {i === route && <ChevronDown />}
                        </button>
                        {i === route && (
                          <div className="qstates">
                            {states.map((s, j) => (
                              <button
                                key={s}
                                aria-pressed={j === state}
                                onClick={() => go(route, j)}
                              >
                                <span />
                                {s}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : null;
                  })}
                  {!pages.some((p) =>
                    p.toLowerCase().includes(search.toLowerCase()),
                  ) && <small>No matching pages</small>}
                </div>
                <div className="qnavlist qdevices">
                  <strong>Artboards</strong>
                  {devices.map((d, i) => {
                    const G = screens[i];
                    return (
                      <button
                        key={d}
                        aria-pressed={i === device}
                        onClick={() => go(route, state, i)}
                      >
                        <G />
                        {d}
                        <small>{widths[i]}</small>
                      </button>
                    );
                  })}
                </div>
              </>
            )}
            <div className="qhelp">
              <button onClick={() => show("Shortcuts")}>
                <Keyboard />
                Shortcuts
              </button>
              <Icon name="Help" action={() => show("Help")}>
                <CircleHelp />
              </Icon>
            </div>
          </div>
        )}
        <div className="qcenter" data-dots={dots}>
          {!preview && (
            <div className="qcanvasbar">
              <div className="qgroup">
                {!left && (
                  <Icon name="Open navigation" action={openNavigation}>
                    <PanelLeftOpen />
                  </Icon>
                )}
                <button onClick={openNavigation}>{pages[route]}</button>
                <ChevronRight />
                <select
                  aria-label="Artboard state"
                  value={state}
                  onChange={(e) => go(route, +e.target.value)}
                >
                  {states.map((s, i) => (
                    <option value={i} key={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div className="qgroup">
                <button
                  aria-pressed={!!comparison}
                  onClick={() => {
                    if (comparison) {
                      compare(null);
                      clear();
                      fitView();
                    } else show("Compare");
                  }}
                >
                  <SplitSquareHorizontal />
                  {comparison ? "Exit compare" : "Compare"}
                </button>
                <span className="qdivider" />
                <Icon name="Zoom out" action={() => zoomAt(z - 0.1)}>
                  <Minus />
                </Icon>
                <button title="Fit to canvas (0)" onClick={fitView}>
                  {Math.round(z * 100)}%
                </button>
                <Icon name="Zoom in" action={() => zoomAt(z + 0.1)}>
                  <Plus />
                </Icon>
                {!right && (
                  <Icon name="Open properties" action={openProperties}>
                    <PanelRightOpen />
                  </Icon>
                )}
              </div>
            </div>
          )}
          <div
            className="qhost"
            ref={host}
            data-tool={tool}
            onPointerDown={(e) => {
              if (tool === "Pan" || e.button === 1) start(e, "pan");
              else if (e.target === host.current) select("");
            }}
            onPointerMove={moving}
            onPointerUp={(e) => {
              const a = drag.current;
              if (!a) return;
              const patch = dragPatch(e);
              if (patch && Object.entries(patch).some(([k, value]) => value !== (k === "width" ? a.w : a.h))) commit(patch);
              cancel();
            }}
            onPointerCancel={cancel}
            onLostPointerCapture={cancel}
            onWheel={(e) => {
              if (!preview && (e.ctrlKey || e.metaKey || tool === "Pan")) {
                const r = e.currentTarget.getBoundingClientRect();
                zoomAt(
                  z * Math.exp(-e.deltaY * 0.002),
                  e.clientX - r.left - r.width / 2,
                  e.clientY - r.top - r.height / 2,
                );
              }
            }}
          >
            <div
              className="qworld"
              style={{
                width: total,
                height: tall,
                transform:
                  "translate(-50%,-50%) translate(" +
                  pan.x +
                  "px," +
                  pan.y +
                  "px) scale(" +
                  z +
                  ")",
              }}
            >
              {views.map((v, i) => {
                const G = screens[v.device],
                  focus = key(current) === key(v);
                return (
                  <div
                    className="qpaper"
                    key={key(v)}
                    style={{ width: width(v), height: height(v) }}
                  >
                    {!preview && (
                      <div
                        className="qcaption"
                        style={{
                          transform: "scale(" + 1 / z + ")",
                          width: width(v) * z,
                        }}
                      >
                        <G />
                        {comparison
                          ? pages[v.route] + " · " + states[v.state]
                          : devices[v.device]}
                        <span>
                          {width(v)} × {height(v)}
                        </span>
                        <Icon
                          name={"Focus " + devices[v.device]}
                          action={() => {
                            compare(null);
                            go(v.route, v.state, v.device);
                          }}
                        >
                          <Maximize />
                        </Icon>
                      </div>
                    )}
                    <Orbit
                      {...v}
                      model={modelFor(v)}
                      tool={tool}
                      heading={heading(v)}
                      editTitle={() => show("Edit title")}
                      select={(s) => choose(s, i)}
                      open={(s) => {
                        overlayOpen(s);
                        pick(!!i);
                        select("");
                      }}
                      reset={() => go(v.route, 0, v.device)}
                      navigate={(r) => {
                        compare(null);
                        go(r, 0, v.device);
                      }}
                      active={focus ? selected : ""}
                      highlight={focus ? flash : ""}
                      interior={(s) =>
                        focus &&
                        s === selected &&
                        tool === "Select" && (
                          <>
                            {["nw", "ne", "sw", "se"].map((dir) => (
                              <span
                                key={dir}
                                className={"qcorner " + dir}
                                style={{ transform: "scale(" + 1 / z + ")" }}
                              />
                            ))}
                            {["Balance card", "Cash flow"].includes(s) && (
                              <>
                                {(s === "Balance card"
                                  ? ["e", "s", "se"]
                                  : ["s"]
                                ).map((dir) => (
                                  <span
                                    key={dir}
                                    className={"qresize " + dir}
                                    onPointerDown={(e) =>
                                      start(e, "resize", dir)
                                    }
                                  />
                                ))}
                                {draft && (
                                  <span className="qmeasure">
                                    {draft.padding !== undefined
                                      ? "Padding " + draft.padding + " px"
                                      : String(style.width || "Auto") +
                                        " × " +
                                        fromSize}
                                  </span>
                                )}
                              </>
                            )}
                          </>
                        )
                      }
                    />
                  </div>
                );
              })}
            </div>
          </div>
          {!preview && (
            <Tools
              tool={tool}
              choose={changeTool}
              undo={history.length ? () => back() : undefined}
              redo={future.length ? () => back(true) : undefined}
            >
              <span className="qdivider" />
              <Icon name="Fit view (0)" action={fitView}>
                <Maximize />
              </Icon>
            </Tools>
          )}
          {toast && (
            <div className="qtoast" role="status">
              <Check />
              {toast}
            </div>
          )}
        </div>
        {!preview && right && (
          <div className="qright">
            <div className="qbetween qprop">
              <strong>Properties</strong>
              <Icon name="Collapse properties" action={() => rightOpen(false)}>
                <PanelRightClose />
              </Icon>
            </div>
            {selected ? (
              <>
                <div className="qobject">
                  <Part />
                  <strong>{selected}</strong>
                  <Icon
                    name="Reset edits"
                    disabled={!styles[target]}
                    action={reset}
                  >
                    <RotateCcw />
                  </Icon>
                </div>
                <div
                  className="qscope"
                  title={
                    local
                      ? "Reset local changes before editing all instances."
                      : "Choose where to apply edits"
                  }
                >
                  <Layers />
                  <select
                    aria-label="Edit scope"
                    value={scope ? "all" : "local"}
                    onChange={(e) => {
                      cancel();
                      wide(e.target.value === "all");
                    }}
                  >
                    <option value="local">This artboard</option>
                    <option disabled={!!local} value="all">
                      All instances
                    </option>
                  </select>
                </div>
                {style.padding !== undefined && (
                  <Section name="Layout">
                    {style.height !== undefined && (
                      <>
                        <div className="qcaption2">Dimensions</div>
                        <div className="qfields">
                          {style.width ? (
                            field("width", "Width", "W", 285, 550)
                          ) : (
                            <span className="qfield">W　Fill</span>
                          )}
                          {field("height", "Height", "H", 210, 410)}
                        </div>
                      </>
                    )}
                    <div className="qcaption2">
                      {selected === "Navigation"
                        ? "Horizontal padding"
                        : "Padding"}
                    </div>
                    <div className="qfields">
                      {field("padding", "Padding", <SquareDashed />, 0, 48)}
                      <input
                        aria-label="Adjust padding"
                        type="range"
                        min={0}
                        max={48}
                        value={Number(style.padding)}
                        onChange={(e) => stage({ padding: +e.target.value })}
                        onPointerUp={() => {
                          if (draft?.padding !== undefined) commit(draft);
                        }}
                        onPointerCancel={cancel}
                        onKeyUp={(e) => {
                          if (e.key === "Escape") cancel();
                          else if (draft?.padding !== undefined) commit(draft);
                        }}
                      />
                    </div>
                  </Section>
                )}
                {style.fontSize && (
                  <Section name="Typography">
                    <button
                      className="qeffect"
                      onClick={() => show("Edit title")}
                    >
                      <Type />
                      Edit text
                    </button>
                    <div className="qfields">
                      {field("fontSize", "Font size", <Type />, 14, 50)}
                      <select
                        aria-label="Font weight"
                        value={Number(style.fontWeight)}
                        onChange={(e) =>
                          commit({ fontWeight: +e.target.value })
                        }
                      >
                        {[400, 500, 600, 700].map((v) => (
                          <option key={v}>{v}</option>
                        ))}
                      </select>
                    </div>
                  </Section>
                )}
                <Section name="Appearance">
                  <div className="qfields">
                    {style.borderRadius !== undefined &&
                      field("borderRadius", "Corner radius", <Radius />, 0, 80)}
                    <Field
                      label="Opacity"
                      prefix={<Blend />}
                      value={Math.round(Number(style.opacity ?? 1) * 100)}
                      min={10}
                      max={100}
                      update={(v) => commit({ opacity: v / 100 })}
                    />
                  </div>
                </Section>
                {style.backgroundColor && (
                  <Section name="Fill">{fill("backgroundColor")}</Section>
                )}
                <Section name="Text color">{fill("color")}</Section>
                <Section name="Effects">
                  <button
                    className="qeffect"
                    onClick={() =>
                      commit({
                        boxShadow: style.boxShadow
                          ? undefined
                          : "0 10px 24px #19164925",
                      })
                    }
                  >
                    <Layers />
                    Drop shadow{style.boxShadow ? <Eye /> : <EyeOff />}
                  </button>
                </Section>
                <Section name="Source">
                  <button className="qeffect" onClick={() => show("Source")}>
                    <Code2 />
                    Orbit.tsx
                    <ArrowUpRight />
                  </button>
                </Section>
              </>
            ) : (
              <div className="qblank">
                <MousePointer2 />
                {tool === "Select"
                  ? "Select a layer to edit its properties."
                  : "Switch to Select to edit this artboard."}
              </div>
            )}
          </div>
        )}
      </div>
      {modal === "Agent" ? (
        <Brief
          context={"Orbit Finance · " + title + " · " + (selected || "Page")}
          close={() => {
            show("");
            propose(null);
          }}
        >
          {selected &&
            style.padding !== undefined &&
            style.borderRadius !== undefined && (
              <div className="qassist">
                <strong>Offline demo · Suggested edit</strong>
                {!proposal ? (
                  <button
                    onClick={() =>
                      propose({
                        padding: Math.max(0, Number(style.padding) - 8),
                        borderRadius: Math.min(12, Number(style.borderRadius)),
                      })
                    }
                  >
                    <Sparkles />
                    Make {selected.toLowerCase()} more compact
                  </button>
                ) : (
                  <>
                    <div>
                      {selected} · {scope ? "All instances" : "This artboard"} ·
                      Padding {String(style.padding)} →{" "}
                      {String(proposal.padding)} px · Radius{" "}
                      {String(proposal.borderRadius)} px
                    </div>
                    <div className="qgroup">
                      <button onClick={() => propose(null)}>Reject</button>
                      <button
                        onClick={() => {
                          commit(proposal, "Applied demo suggestion");
                          show("");
                          propose(null);
                        }}
                      >
                        Apply suggestion
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
        </Brief>
      ) : (
        modal && (
          <Sheet title={modal} close={() => show("")}>
            {modal === "Edit title" && (
              <form
                className="qedit"
                onSubmit={(e) => {
                  e.preventDefault();
                  const copy = String(
                    new FormData(e.currentTarget).get("copy"),
                  ).trim();
                  if (copy && copy !== heading(current)) commit({ copy });
                  show("");
                }}
              >
                <input
                  name="copy"
                  aria-label="Page title"
                  autoFocus
                  onFocus={(e) => e.target.select()}
                  defaultValue={heading(current)}
                  maxLength={68}
                  required
                  pattern=".*[^ ].*"
                />
                <button className="qprimary">Apply text</button>
              </form>
            )}
            {modal === "Compare" && (
              <Compare
                view={first}
                done={(v) => {
                  compare(v);
                  clear();
                  fitView();
                  show("");
                }}
              />
            )}
            {modal === "Projects" && (
              <>
                <small>Current project</small>
                <button onClick={() => show("")}>
                  <FolderOpen /> Orbit Finance · Demo <Check />
                </button>
                <button onClick={() => show("Connect a project")}>
                  <Plus />
                  Connect a project
                </button>
                <button onClick={() => show("Settings")}>
                  <Settings />
                  Project settings
                </button>
                <button onClick={() => show("Shortcuts")}>
                  <Keyboard />
                  Shortcuts
                </button>
                <button onClick={() => show("Help")}>
                  <CircleHelp />
                  Help
                </button>
              </>
            )}
            {modal === "Connect a project" && (
              <>
                Start Quil Connect from a trusted local project and open its
                pairing link. Choose Open project to review the development
                script. This standalone demo only saves edits in this tab.
              </>
            )}
            {modal === "Settings" && (
              <>
                <label>
                  <input
                    type="checkbox"
                    checked={dots}
                    onChange={() => grid(!dots)}
                  />{" "}
                  Canvas dots
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={motion}
                    onChange={() => animate(!motion)}
                  />{" "}
                  Interface motion
                </label>
                <small>
                  Orbit Finance · Demo edits stay in this tab. No project files
                  are changed.
                </small>
                <button
                  onClick={() => {
                    if (confirm("Clear all edits to the demo?")) {
                      persist({}, "Demo reset");
                      past([]);
                      ahead([]);
                      go(0, 0, 0);
                      compare(null);
                      show("");
                    }
                  }}
                >
                  <RotateCcw /> Reset demo
                </button>
              </>
            )}
            {modal === "Source" && (
              <>
                <small>{title} · Session style overrides</small>
                <pre>{JSON.stringify(styles[target] || {}, null, 2)}</pre>
                <a
                  download="Orbit-overrides.json"
                  href={
                    "data:application/json;charset=utf-8," +
                    encodeURIComponent(JSON.stringify(styles, null, 2))
                  }
                >
                  Export all demo overrides
                </a>
              </>
            )}
            {modal === "Shortcuts" &&
              [
                "Select · V",
                "Interact · I",
                "Pan · H",
                "Fit to canvas · 0",
                "Undo · Ctrl / ⌘ Z",
                "Redo · Ctrl / ⌘ Shift Z",
                "Cancel · Escape",
              ].map((k) => (
                <div className="qbetween" key={k}>
                  {k.split(" · ")[0]}
                  <kbd>{k.split(" · ")[1]}</kbd>
                </div>
              ))}
            {modal === "Help" && (
              <>
                Select an element to adjust it in Properties. Switch to Interact
                and click a transaction, then press V to edit its details. Use
                Pan to move around the canvas and Compare to check another view.
                Demo edits are local to this tab.
                <button onClick={() => show("Shortcuts")}>
                  View shortcuts
                </button>
              </>
            )}
          </Sheet>
        )
      )}
    </div>
  );
}
function Compare({ view, done }: { view: View; done: (v: View) => void }) {
  const [r, set] = useState(view.route),
    [s, state] = useState(view.state),
    [d, device] = useState(view.device === 2 ? 0 : 2);
  return (
    <>
      {[pages, states, devices].map((list, i) => (
        <label key={i}>
          {["Page", "State", "Viewport"][i]}
          <select
            value={[r, s, d][i]}
            onChange={(e) => [set, state, device][i](+e.target.value)}
          >
            {list.map((v, j) => (
              <option value={j} key={v}>
                {v}
              </option>
            ))}
          </select>
        </label>
      ))}
      <button
        className="qprimary"
        disabled={key(view) === key({ route: r, state: s, device: d })}
        onClick={() => done({ route: r, state: s, device: d })}
      >
        Compare artboards
      </button>
    </>
  );
}

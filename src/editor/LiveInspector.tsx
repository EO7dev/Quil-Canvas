import { appearance } from "../engine/commands/appearance.mjs";
import { useSyncExternalStore, useEffect, useRef, useState, type CSSProperties } from "react";
import type {
  MappingTrace,
  VisualRequest,
  StyleContext,
  VisualResult,
  SizeProperty,
  CommandProperty,
  SizingStrategy,
  InteractionState,
  InteractionPreview,
  EditScope,
  Task,
  Property,
  Box,
  LiveObservation as Observation,
} from "../../contracts/Quil-Engine-Contract";
import type { Selection } from "../engine/inspection/live";
import { sizingName,sizingLabel,type LivePaddingController } from "./useLivePadding";

const fields = {
  "Size & position": [
    "width",
    "height",
    "min-width",
    "max-width",
    "min-height",
    "max-height",
    "position",
    "top",
    "right",
    "bottom",
    "left",
    "box-sizing",
    "overflow-x",
    "overflow-y",
  ],
  Spacing: [
    "padding-top",
    "padding-right",
    "padding-bottom",
    "padding-left",
    "margin-top",
    "margin-right",
    "margin-bottom",
    "margin-left",
    "row-gap",
    "column-gap",
  ],
  Appearance: [
    "color",
    "background-color",
    "background-image",
    "border-radius",
    "border-top",
    "border-right",
    "border-bottom",
    "border-left",
    "box-shadow",
    "opacity",
    "transform",
  ],
  Typography: [
    "font-family",
    "font-size",
    "font-weight",
    "line-height",
    "letter-spacing",
    "text-align",
  ],
  Layout: [
    "display",
    "flex-direction",
    "flex-wrap",
    "flex-grow",
    "flex-shrink",
    "flex-basis",
    "align-items",
    "align-self",
    "justify-content",
    "justify-self",
    "grid-template-columns",
    "grid-template-rows",
    "grid-row",
    "grid-column",
  ],
};
const round = (n: number) => Math.round(n);
const dimensions = (b: Box) => round(b.width) + " × " + round(b.height);
type Visual = (request: VisualRequest) => Task<VisualResult>;
const labels = {
  instance: "This instance",
  page: "This page",
  global: "Across the product",
};
type PreviewInteraction=(instance:string,state:InteractionState|"clear")=>Task<InteractionPreview|null>;
function ChangeSize({
  value,
  visual,
  saving,
  interaction,
  padding,
}: {
  value: Observation;
  visual: Visual;
  saving: boolean;
  interaction: PreviewInteraction;
  padding: LivePaddingController;
}) {
  const [property, choose] = useState<CommandProperty>("width");
  const [strategy,setStrategy]=useState<SizingStrategy|"existing">("existing");
  const [kind, setKind] = useState<StyleContext["kind"]>("base");
  const [edge, setEdge] = useState<"min" | "max">("max");
  const [limit, setLimit] = useState("768");
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] =
    useState<Extract<VisualResult, { status: "ready" }>>();
  const [error, setError] = useState("");
  function clear() {
    setPlan(undefined);
    setError("");
  }
  const pinned=value.interactionPreview;
  const conditional=kind!=="base"&&kind!=="media";
  const mismatch=!!pinned&&pinned.kind!==kind;
  async function previewState(next:InteractionState|"clear"){
    if(busy||saving)return;
    setBusy(true);clear();
    try{
      const result=await interaction(value.target.instance,next);
      if(!result.ok)setError(result.error.code==="UNSUPPORTED"
        ?"This state cannot be previewed safely. Use a supported CSS Module rule or clear the preview."
        :result.error.message+" "+result.error.nextAction);
    }finally{setBusy(false);}
  }
  const dimension=property==="width"||property==="height";
  const typed=appearance.isTyped(property);
  const spacing=!["width","height","padding","border-radius"].includes(property);
  const numeric=strategy==="existing"||strategy==="fixed"||strategy==="relative";
  const valid=(kind!=="media"||/^[1-9]\d{0,3}$/.test(limit)) &&
    (!numeric||(/^\d{1,5}$/.test(draft)&&Number(draft)<=(strategy==="relative"?100:10000)));
  const proposed=numeric?draft+(strategy==="relative"?"%":"px"):
    strategy==="fill"?"Fill (100%)":strategy==="hug"?"Hug content":"Auto";
  async function run(scope?: EditScope) {
    if (spacing || busy || saving || !valid || mismatch) return;
    setBusy(true);
    setError("");
    try {
      const result = await visual({
        instance: value.target.instance,
        property:property as SizeProperty,
        context:
          kind === "media" ? { kind, edge, px: Number(limit) } : { kind },
        value: numeric?Number(draft):undefined,
        strategy: dimension&&strategy!=="existing"?strategy:undefined,
        commit: scope && plan ? { scope, ticket: plan.ticket, ...(scope==="global" && value.context.scenario ? {sharedState:value.context.scenario} : {}) } : undefined,
      });
      if (result.ok && result.value.status === "ready") setPlan(result.value);
      else {
        setPlan(undefined);
        if (!result.ok) setError(result.error.message);
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="visual-size" aria-label="Change size">
      {value.confidence==="approximate"&&<small className="inspect-note">Clipping or transforms can make measurements approximate. If an adjustment is blocked, select an unclipped layer or review its source.</small>}
      {value.context.scenario && <small>Only this state edits a guarded branch. Shared edits can affect other states and routes.</small>}
      <div>
        <select
          aria-label="Size property"
          disabled={busy || saving || padding.locked}
          value={property}
          onChange={(e) => {
            choose(e.target.value as CommandProperty);
            setStrategy("existing");
            if(!["width","height","padding","border-radius"].includes(e.target.value)) setKind("base");
            setDraft("");
            clear();
          }}
        >
          <option value="width">Width</option>
          <option value="height">Height</option>
          <option value="padding">Padding</option>
          <option value="border-radius">Radius</option>
          <optgroup label="Spacing">
            {(["padding-inline","padding-block","padding-top","padding-right","padding-bottom","padding-left","gap","row-gap","column-gap"] as const).map(p=><option key={p} value={p}>{sizingLabel(p)}</option>)}
          </optgroup>
          <optgroup label="Appearance & alignment">{appearance.properties.map(p=><option key={p} value={p}>{sizingLabel(p as CommandProperty)}</option>)}</optgroup>
          <optgroup label="Content"><option value="text">Literal text</option></optgroup>
        </select>
        {dimension&&<select aria-label="Sizing mode" value={strategy} disabled={busy||saving}
          onChange={e=>{setStrategy(e.target.value as SizingStrategy|"existing");setDraft("");clear();}}>
          <option value="existing">Pixels (preserve source mode)</option>
          <option value="fixed">Set fixed pixels</option>
          <option value="relative">Percentage</option>
          <option value="fill">Fill available space</option>
          <option value="hug">Hug content</option>
          <option value="auto">Auto</option>
        </select>}
        {!spacing&&numeric&&<><input
          aria-label={strategy==="relative"?"New size in percent":"New size in pixels"}
          inputMode="numeric"
          disabled={busy || saving}
          placeholder={strategy==="relative"?"0–100":value.computed[property]?.replace(/px$/, "")}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            clear();
          }}
        />{" "}
        {strategy==="relative"?"%":"px"}</>}
      </div>
      <div>
        <label htmlFor="style-context">Rule</label>
        <select
          id="style-context"
          disabled={busy || saving || spacing}
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as StyleContext["kind"]);
            clear();
          }}
        >
          <option value="base">Current style</option>
          <option value="media">Breakpoint</option>
          <option value="hover">Hover</option>
          <option value="focus">Focus</option>
          <option value="focus-visible">Focus visible</option>
          <option value="active">Active</option>
          <option value="disabled">Disabled</option>
        </select>
      </div>
      {kind === "media" && (
        <div>
          <select
            aria-label="Breakpoint direction"
            disabled={busy || saving}
            value={edge}
            onChange={(e) => {
              setEdge(e.target.value as "min" | "max");
              clear();
            }}
          >
            <option value="max">At most</option>
            <option value="min">At least</option>
          </select>
          <input
            aria-label="Breakpoint in pixels"
            disabled={busy || saving}
            inputMode="numeric"
            value={limit}
            onChange={(e) => {
              setLimit(e.target.value);
              clear();
            }}
          />
          px
        </div>
      )}
      {conditional&&(!pinned||pinned.kind!==kind)&&
        <button disabled={busy||saving} onClick={()=>void previewState(kind as InteractionState)}>
          Preview {kind} state
        </button>}
      {pinned&&<>
        <p role="status">CSS preview · {pinned.kind}{pinned.authored?"":" (no authored rule yet)"}</p>
        <small>Visual state only; native events and application logic are unchanged.</small>
        <button disabled={busy||saving} onClick={()=>void previewState("clear")}>Clear state preview</button>
      </>}
      {mismatch&&<small>Clear the pinned state or choose its matching rule before editing.</small>}
      {kind !== "base" && (
        <small>
          CSS Modules only. Activate the matching state or viewport before saving.
        </small>
      )}
      {property === "padding" && kind === "base" && padding.supported && !padding.locked && (
        <button disabled={busy || saving || !!pinned} title="Shift-click to preview just this instance when supported" onClick={event => { clear(); void padding.prepare(value.target.instance, "padding", event.shiftKey && !value.context.scenario); }}>
          Adjust padding live
        </button>
      )}
      {/* M07b live sizing: width, height and radius reuse the exact M06
          command lifecycle. They get numeric, keyboard and scrubber entry;
          the canvas spacing handle stays padding-only geometry. */}
      {property!=="padding" &&
        kind === "base" &&
        padding.supported &&
        !padding.locked && (
          <button
            disabled={busy || saving || !!pinned}
            title="Shift-click to preview just this instance when supported"
            onClick={(event) => {
              clear();
              void padding.prepare(
                value.target.instance,
                property,
                event.shiftKey && !value.context.scenario,
              );
            }}
          >
            Adjust {sizingName(property)} live
          </button>
        )}
      {spacing?<small>{property==="text"?"Edit one existing literal text node. Expressions, generated, translated and ambiguous copy are unavailable.":typed?"Edit an existing literal appearance declaration. Inherited, ambiguous and dynamic styles are unavailable.":"Only existing, unambiguous pixel spacing can be changed. Select the flex or grid container to edit its gaps."}</small>:!plan ? (
        <button disabled={!valid || busy || saving || mismatch} onClick={() => void run()}>
          Choose where to apply
        </button>
      ) : (
        <>
          <span>
            Apply {proposed} {property}{" "}
            {kind === "media"
              ? "(" + edge + "-width " + limit + "px)"
              : kind === "base"
                ? ""
                : "on " + kind}{" "}
            to
          </span>
          {(["instance", "page", "global"] as const)
            .filter((s) => plan.scopes.includes(s))
            .map((s) => (
              <button
                key={s}
                disabled={busy || saving || mismatch}
                onClick={() => { if (allowScope(value.context.scenario,s)) void run(s); }}
              >
                {value.context.scenario ? stateLabel(s) : labels[s]}
              </button>
            ))}
          {plan.layoutPreview?.assessment && (
            <div aria-label="Layout preview">
              <p>Layout preview · current view only</p>
              {plan.layoutPreview.assessment.measurement === "simulated" ? (
                <p>Measured {plan.layoutPreview.assessment.measured}px; {plan.layoutPreview.assessment.moved} nearby elements changed position or size.</p>
              ) : <p>Could not simulate this change reliably.</p>}
              {plan.layoutPreview.assessment.issues.length > 0 && (
                <p role="status">{plan.layoutPreview.assessment.issues.map(issue => ({
                  "overflow-x":"Horizontal overflow may increase",
                  "overflow-y":"Vertical overflow may increase",
                  "siblings-moved":"Nearby elements move or resize",
                  reflow:"Layout may reflow",
                  inactive:"Rule is inactive",
                  clamped:"Requested value may be constrained",
                  incomplete:"Layout evidence is incomplete",
                  unverified:"Layout result is unverified",
                })[issue]).join(". ")}.</p>
              )}
              <small>Checked for this view. Shared instances and other states have not been verified. The layout will be checked again before saving.</small>
            </div>
          )}
          {plan.scopes.includes("global") && (
            <p>
              Across the product changes this shared design wherever it’s used.
            </p>
          )}
          <button disabled={busy || saving} onClick={clear}>
            Cancel
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

function PaddingScrubber({ padding, axis = "x", scale = 1, style, canvas = false }: {
  padding: LivePaddingController;
  axis?: "x" | "y";
  scale?: number;
  style?: CSSProperties;
  canvas?: boolean;
}) {
  const scrubberLabel = sizingLabel(padding.property);
  const controller = useRef(padding);
  controller.current = padding;
  const drag = useRef<{ pointer: number; start: number; value: number; last: number; scale: number } | null>(null);
  const releasedBounds = useRef<{ left: number; top: number; width: number; height: number } | null>(null);
  function holdPosition(node: HTMLButtonElement) {
    if (!canvas) return;
    const { left, top, width, height } = node.getBoundingClientRect();
    releasedBounds.current = { left, top, width, height };
  }
  useEffect(() => () => {
    if (drag.current) void controller.current.cancel();
  }, []);
  return (
    <button
      type="button"
      role="slider"
      aria-label={canvas
        ? scrubberLabel + " handle"
        : scrubberLabel + " scrubber"}
      aria-valuemin={0}
      aria-valuemax={10000}
      aria-valuenow={padding.value}
      aria-valuetext={padding.value + " pixels"}
      aria-orientation={axis === "y" ? "vertical" : "horizontal"}
      disabled={!padding.editing}
      className={canvas ? "live-padding-handle" : "live-padding-scrubber"}
      style={canvas && !padding.editing && releasedBounds.current
        ? { ...style, ...releasedBounds.current, position: "fixed" }
        : style}
      title={"Drag to adjust " + sizingName(padding.property) + ". Enter applies; Escape cancels."}
      onPointerDown={(event) => {
        if (!padding.editing || event.button !== 0 || !event.isPrimary || drag.current) return;
        releasedBounds.current = null;
        event.preventDefault();
        event.currentTarget.focus();
        try { event.currentTarget.setPointerCapture(event.pointerId); }
        catch { void padding.cancel(); return; }
        drag.current = {
          pointer: event.pointerId,
          start: axis === "y" ? event.clientY : event.clientX,
          value: padding.value,
          last: padding.value,
          scale,
        };
      }}
      onPointerMove={(event) => {
        const active = drag.current;
        if (!active || active.pointer !== event.pointerId) return;
        const position = axis === "y" ? event.clientY : event.clientX;
        const next = Math.max(0, Math.min(10000, Math.round(active.value + (position - active.start) / active.scale)));
        if (next === active.last) return;
        active.last = next;
        controller.current.change(String(next), true);
      }}
      onPointerUp={(event) => {
        if (drag.current?.pointer !== event.pointerId) return;
        // Native pointer-up releases capture too; it must not cancel a commit.
        holdPosition(event.currentTarget);
        drag.current = null;
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          event.currentTarget.releasePointerCapture(event.pointerId);
        void controller.current.commit();
      }}
      onPointerCancel={(event) => {
        if (drag.current?.pointer !== event.pointerId) return;
        drag.current = null;
        void controller.current.cancel();
      }}
      onLostPointerCapture={() => {
        if (!drag.current) return;
        drag.current = null;
        void controller.current.cancel();
      }}
      onKeyDown={(event) => {
        if (["ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft"].includes(event.key)) {
          event.preventDefault();
          const sign = event.key === "ArrowUp" || event.key === "ArrowRight" ? 1 : -1;
          padding.nudge(sign * (event.shiftKey ? 10 : 1));
        } else if (event.key === "Enter") {
          event.preventDefault();
          holdPosition(event.currentTarget);
          void padding.commit();
        } else if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          drag.current = null;
          void padding.cancel();
        }
      }}
    >
      {canvas ? <span /> : "Drag " + scrubberLabel.toLowerCase()}
    </button>
  );
}

function stateLabel(scope: EditScope) {
  return scope === "instance" ? "Only this state" : "Edit shared source";
}
function allowScope(scenario: unknown, scope: EditScope) {
  return !scenario || scope === "instance" ||
    window.confirm("This source is shared. Editing it can change Default and other states or routes. Continue with a shared edit?");
}
export function LivePadding({ padding, scenario }: { padding: LivePaddingController; scenario?: string | null }) {
  useSyncExternalStore(padding.draftStore.subscribe, padding.draftStore.read);
  if (!padding.visible) return null;
  const result = padding.result;
  const persisting = padding.recoverable || ["commit", "undo", "redo"].includes(padding.pending ?? "");
  const sourcePreview = result && "sourcePreview" in result &&
    (result.state !== "editing" || String(result.value) === padding.draft) ? result.sourcePreview : undefined;
  const name = sizingName(padding.property);
  const capital = sizingLabel(padding.property);
  return (
    <section className="live-padding" aria-label={"Live " + name + " adjustment"} data-state={result?.state ?? padding.pending ?? "unavailable"}>
      <h4>Live {name}</h4>
      {padding.status && <p role="status">{padding.status}</p>}
      {result && "coverage" in result && result.coverage && result.check && (
        <small>
          {labels[result.coverage.scope]} · {result.check.tag} at {result.coverage.viewport.width} × {result.coverage.viewport.height}
          {" · "}{result.coverage.peers} sibling controls. Other views unchecked.
        </small>
      )}
      {padding.available && (
        <div className="live-padding-actions">
          {padding.available.scopes.map((scope) => (
            <button autoFocus={padding.available?.scopes.length === 1} key={scope} disabled={!!padding.pending} onClick={() => { if(allowScope(scenario,scope)) void padding.begin(scope, scope==="global" && scenario ? scenario : undefined); }}>{scenario ? stateLabel(scope) : labels[scope]}</button>
          ))}
        </div>
      )}
      {result?.state === "editing" && (
        <>
          <small>Preview only. Apply saves to {(scenario ? stateLabel(result.scope) : labels[result.scope]).toLowerCase()}.</small>
          <label className="live-padding-value">
            {capital}
            <input
              autoFocus
              list={padding.appearance&&appearance.options(padding.property).length?"quil-live-appearance-values":undefined}
              type={padding.typed?"text":"number"}
              maxLength={padding.text?appearance.TEXT_LIMIT:undefined}
              min={padding.typed?undefined:0}
              max={padding.typed?undefined:10000}
              step={padding.typed?undefined:1}
              aria-label={"Live " + name + (padding.typed?" value":" in pixels")}
              aria-invalid={!padding.valid}
              value={padding.draft}
              disabled={!padding.editing}
              onChange={(event) => padding.change(event.target.value)}
              onKeyDown={(event) => {
                if (!padding.typed&&(event.key === "ArrowUp" || event.key === "ArrowDown")) {
                  event.preventDefault();
                  padding.nudge((event.key === "ArrowUp" ? 1 : -1) * (event.shiftKey ? 10 : 1));
                } else if (event.key === "Enter") {
                  event.preventDefault();
                  void padding.commit();
                } else if (event.key === "Escape") {
                  event.preventDefault();
                  event.stopPropagation();
                  void padding.cancel();
                }
              }}
            />
            {padding.appearance&&appearance.options(padding.property).length>0&&<datalist id="quil-live-appearance-values">{appearance.options(padding.property).map(option=><option key={option} value={option}/>)}</datalist>}
            {!padding.typed&&"px"}
          </label>
          {padding.appearance&&["color","background-color","border-color"].includes(padding.property)&&<input type="color" aria-label={"Pick "+name} disabled={!padding.editing} value={/^#[0-9a-f]{6}$/.test(padding.draft)?padding.draft:"#000000"} onChange={e=>padding.change(e.target.value)}/>}
          {padding.typed&&<small>{appearance.hint(padding.property)}</small>}
          {!padding.valid && <small>{padding.text?"Enter nonblank single-line copy without control characters.":padding.appearance?"Choose a supported value for this property.":"Enter a whole number from 0 to 10,000."}</small>}
          {!padding.typed&&<PaddingScrubber padding={padding} />}
          <button disabled={!padding.editing || !padding.valid} onClick={() => void padding.commit()}>Apply {name}</button>
          <small>Enter saves · Escape cancels</small>
        </>
      )}
      {sourcePreview && <details className="live-padding-source"><summary>View source change</summary><pre>{sourcePreview}</pre></details>}
      {padding.locked && padding.cancellable && <button disabled={padding.pending === "cancel"} onClick={() => void padding.cancel()}>{padding.restoring ? "Retry restoring " + name : "Cancel " + name + " adjustment"}</button>}
      {persisting && <button onClick={() => void padding.recover()}>Check {name} status</button>}
      {result?.state === "saved-unverified" && !padding.recoveryRequired && <button disabled={!!padding.pending} onClick={() => void padding.verifyAgain()}>Verify {name} again</button>}
      {(result?.state === "rejected" || (result?.state === "unchanged" && padding.error)) && padding.draft && <p>Requested {name}: {padding.draft}{padding.typed?"":"px"}. Your desired value is retained.</p>}
      {padding.error && <p role="alert">{padding.error}</p>}
    </section>
  );
}
type Mapper = (
  instance: string,
  property: Property,
  review?: string,
) => Task<MappingTrace>;
function Source({ instance, map }: { instance: string; map: Mapper }) {
  const [property, set] = useState<Property>("width");
  const [result, show] = useState<MappingTrace | string>("");
  async function run(review?: string) {
    show("Checking…");
    const r = await map(instance, property, review);
    show(
      r.ok
        ? r.value
        : r.error.code + " · " + r.error.message + " " + r.error.nextAction,
    );
  }
  return (
    <section className="inspect-source" aria-label="Source">
      <select
        aria-label="Inspect property"
        disabled={result === "Checking…"}
        value={property}
        onChange={(e) => {
          set(e.target.value as Property);
          show("");
        }}
      >
        {[
          "width",
          "height",
          "padding",
          "border-radius",
          "justify-self",
          "text",
        ].map((p) => (
          <option key={p}>{p}</option>
        ))}
      </select>
      <button disabled={result === "Checking…"} onClick={() => void run()}>
        Explain source
      </button>
      <div role="status" style={{ overflowWrap: "anywhere" }}>
        {typeof result === "string" ? (
          result
        ) : (
          <>
            <p>
              {result.affected} mounted · Read only. Other routes and future
              data unknown.
            </p>
            {result.review ? (
              <button onClick={() => void run(result.review)}>
                Review shared source
              </button>
            ) : (
              <>
                <strong>{result.authored}</strong>{" "}
                {result.computed && " → " + result.computed}
                <p>
                  {result.owner?.file} · line {result.line} [
                  {result.span?.start}, {result.span?.end})
                </p>
                <p>
                  Rendered by {result.jsx?.file} at {result.jsx?.span.start}
                </p>
                {result.jsx?.component && (
                  <p>
                    {result.jsx.component} · {result.jsx.callers.length}{" "}
                    possible calls in this file
                    {result.jsx.callers.length > 0 &&
                      " at " +
                        result.jsx.callers.map((c) => c.start).join(", ")}
                  </p>
                )}
                <p>
                  {[result.layer, ...result.conditions]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
export function Inspector({
  globals,
  hybrid,
  visual,
  saving,
  interaction,
  padding,
  map,
  value,
  lost,
  select,
}: {
  visual: Visual;
  saving: boolean;
  interaction: PreviewInteraction;
  padding: LivePaddingController;
  map: Mapper;
  globals?:()=>void;
  hybrid?: React.ReactNode;
  value: Observation | null;
  lost: boolean;
  select: (id: string | null) => void;
}) {
  return (
    <aside className="inspect-panel" aria-label="Properties">
      <h3>Properties</h3>
      <LivePadding padding={padding} scenario={value?.context.scenario} />
      {!value ? (
        <p>
          {lost
            ? "The element changed. Select it again."
            : "Select an element to inspect its live appearance."}
        </p>
      ) : (
        <>
          <nav aria-label="Element hierarchy">
            {[...value.ancestors].reverse().map((a) => (
              <button
                type="button"
                key={a.instance}
                onClick={() => select(a.instance)}
              >
                {a.layer ?? a.tag}
              </button>
            ))}
            <strong>{value.layer ?? value.tag}</strong>
          </nav>
          {(value.target.site || value.externalCandidate) && (
            <ChangeSize
              key={"size" + value.target.instance}
              value={value}
              visual={visual}
              saving={saving}
              interaction={interaction}
              padding={padding}
            />
          )}
          {globals&&<button disabled={saving} onClick={globals}>Compare in Globals</button>}
          {hybrid}
          <Source
            key={"source" + value.target.instance}
            instance={value.target.instance}
            map={map}
          />
          <div className="inspect-size">{dimensions(value.bounds)} px</div>

          {value.text && <p>{value.text}</p>}
          {value.text&&value.target.site&&padding.supported&&!padding.locked&&<button disabled={saving||!!value.interactionPreview} onClick={()=>void padding.prepare(value.target.instance,"text")}>Edit literal copy</button>}

          <details><summary>Layout evidence</summary>
          <p>X {round(value.bounds.x)} · Y {round(value.bounds.y)}</p>
          {value.parentDisplay && (
            <p>
              Parent · {value.parentDisplay}{" "}
              {value.parentBounds && dimensions(value.parentBounds)}
            </p>
          )}
          <p>
            Identity · {value.identity} · Geometry · {value.confidence}
          </p>
          {value.flex && (
            <p>
              Flex · {value.flex.direction} · {value.flex.wrap} ·{" "}
              {value.flex.siblings} siblings
            </p>
          )}
          {value.cell && <p>Cell · {dimensions(value.cell)}</p>}
          {value.context.scenario && <p>Scenario · {value.context.scenario}</p>}
          {value.states.length > 0 && <p>State · {value.states.join(", ")}</p>}
          {value.animated.length > 0 && (
            <p>Motion · {value.animated.join(", ")}</p>
          )}
          </details>
          {Object.entries(fields).map(([name, keys]) => (
            <details
              key={name}
              open={name === "Size & position" || name === "Appearance"}
            >
              <summary>{name}</summary>
              <dl>
                {keys.map((key) => {
                  const computed = value.computed[key];
                  const status = !computed
                    ? "Unavailable"
                    : value.animated.includes(key)
                      ? "Animated"
                      : value.dynamic.includes(key)
                        ? "Dynamic"
                        : "Observed";
                  return (
                    <div key={key}>
                      <dt>{key}</dt>
                      <dd title={status}>
                        {computed || "Unavailable"}
                        {computed && status !== "Observed" && (
                          <small>{status}</small>
                        )}
                      </dd>
                    </div>
                  );
                })}
              </dl>
            </details>
          ))}
        </>
      )}
    </aside>
  );
}
export function Outlines({
  value,
  zoom,
  onPoint,
  padding,
}: {
  value: Selection;
  zoom: number;
  onPoint: (x: number, y: number) => void;
  padding: LivePaddingController;
}) {
  useSyncExternalStore(padding.draftStore.subscribe, padding.draftStore.read);
  const v = value.observation;
  const clip = value.outline;
  const handle = useRef<{ command: string; scale: number; style: CSSProperties } | null>(null);
  const command = padding.result && "command" in padding.result ? padding.result.command : undefined;
  const handleReady = padding.property === "padding" && padding.editing && v && clip && padding.owner === v.target.instance &&
    ["exact", "derived"].includes(v.confidence) && !v.corners &&
    v.bounds.width === clip.width && v.bounds.height === clip.height;
  if (handleReady && command) {
    handle.current = {
      command,
      scale: zoom,
      style: {
        left: (v.bounds.x + v.bounds.width / 2) * zoom - 16,
        top: Math.max(0, (v.bounds.y + (Number.parseFloat(v.computed["border-top"] ?? "") || 0) + padding.value / 2) * zoom - 6),
      },
    };
  }
  const completing = padding.restoring || ["preparing", "editing", "saving", "verifying", "uncertain"].includes(padding.result?.state ?? "");
  if (!completing || handle.current?.command !== command) handle.current = null;
  const css = (box: Box) => ({
    left: box.x * zoom,
    top: box.y * zoom,
    width: box.width * zoom,
    height: box.height * zoom,
  });
  const space = (kind: string) =>
    ["top", "right", "bottom", "left"]
      .map(
        (side) =>
          Math.max(0, parseFloat(v?.computed[kind + "-" + side] ?? "") || 0) *
            zoom +
          "px",
      )
      .join(" ");
  return (<>
    <div
      className="inspect-layers"
      style={{ height: zoom * 100 + "%", overflow: "hidden" }}
      aria-hidden="true"
    >
      {value.shields.map((box, i) => (
        <div
          key={i}
          className="inspect-shield"
          style={css(box)}
          onClick={(e) => {
            const rect = e.currentTarget.parentElement!.getBoundingClientRect();
            onPoint(
              (e.clientX - rect.left) / zoom,
              (e.clientY - rect.top) / zoom,
            );
          }}
        />
      ))}
      {v?.parentBounds && (
        <div className="inspect-parent" style={css(v.parentBounds)} />
      )}
      {value.hover && (
        <div className="inspect-hover" style={css(value.hover)} />
      )}
      {v &&
        value.outline &&
        value.outline.width > 0 &&
        value.outline.height > 0 && (
          <div
            className="inspect-outline"
            style={{
              ...css(value.outline),
              outline: v.corners ? "none" : undefined,
            }}
          >
            {v.corners && clip && (
              <svg
                width="100%"
                height="100%"
                style={{ position: "absolute", inset: 0 }}
              >
                <polygon
                  fill="none"
                  stroke="var(--q-selection)"
                  strokeWidth="2"
                  points={v.corners
                    .map((p) =>
                      [(p.x - clip.x) * zoom, (p.y - clip.y) * zoom].join(","),
                    )
                    .join(" ")}
                />
              </svg>
            )}
            {v.confidence !== "approximate" &&
              v.confidence !== "unstable" &&
              v.bounds.width === value.outline.width &&
              v.bounds.height === value.outline.height && (
                <>
                  <span style={{ borderWidth: space("padding") }} />
                  <span
                    className="inspect-margin"
                    style={{
                      borderWidth: space("margin"),
                      inset: space("margin")
                        .split(" ")
                        .map((x) => "-" + x)
                        .join(" "),
                    }}
                  />
                </>
              )}
            <b
              style={
                value.outline.y * zoom < 22 ? { top: 0 } : { bottom: "100%" }
              }
            >
              {dimensions(v.bounds)}
            </b>
          </div>
        )}
      {value.highlight && (
        <div className="inspect-flash" style={css(value.highlight)} />
      )}
    </div>
    {handle.current && (
        <PaddingScrubber
          key={handle.current.command}
          padding={handleReady ? padding : { ...padding, editing: false }}
          canvas
          axis="y"
          scale={handle.current.scale}
          style={handle.current.style}
        />
      )}
  </>);
}

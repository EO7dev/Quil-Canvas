import { useState } from "react";
import type {
  MappingTrace,
  VisualRequest,
  StyleContext,
  VisualResult,
  SizeProperty,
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
const round = (n: number) => Math.round(n * 10) / 10;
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
}: {
  value: Observation;
  visual: Visual;
  saving: boolean;
  interaction: PreviewInteraction;
}) {
  const [property, choose] = useState<SizeProperty>("width");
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
  const numeric=strategy==="existing"||strategy==="fixed"||strategy==="relative";
  const valid=(kind!=="media"||/^[1-9]\d{0,3}$/.test(limit)) &&
    (!numeric||(/^\d{1,5}$/.test(draft)&&Number(draft)<=(strategy==="relative"?100:10000)));
  const proposed=numeric?draft+(strategy==="relative"?"%":"px"):
    strategy==="fill"?"Fill (100%)":strategy==="hug"?"Hug content":"Auto";
  async function run(scope?: EditScope) {
    if (busy || saving || !valid || mismatch) return;
    setBusy(true);
    setError("");
    try {
      const result = await visual({
        instance: value.target.instance,
        property,
        context:
          kind === "media" ? { kind, edge, px: Number(limit) } : { kind },
        value: numeric?Number(draft):undefined,
        strategy: dimension&&strategy!=="existing"?strategy:undefined,
        commit: scope && plan ? { scope, ticket: plan.ticket } : undefined,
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
      <div>
        <select
          aria-label="Size property"
          disabled={busy || saving}
          value={property}
          onChange={(e) => {
            choose(e.target.value as SizeProperty);
            setStrategy("existing");
            setDraft("");
            clear();
          }}
        >
          <option value="width">Width</option>
          <option value="height">Height</option>
          <option value="padding">Padding</option>
          <option value="border-radius">Radius</option>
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
        {numeric&&<><input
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
          disabled={busy || saving}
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
      {!plan ? (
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
                onClick={() => void run(s)}
              >
                {labels[s]}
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
  visual,
  saving,
  interaction,
  map,
  value,
  lost,
  select,
}: {
  visual: Visual;
  saving: boolean;
  interaction: PreviewInteraction;
  map: Mapper;
  value: Observation | null;
  lost: boolean;
  select: (id: string | null) => void;
}) {
  return (
    <aside className="inspect-panel" aria-label="Properties">
      <h3>Properties</h3>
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
                {a.tag}
              </button>
            ))}
            <strong>{value.tag}</strong>
          </nav>
          {(value.target.site || value.externalCandidate) && (
            <ChangeSize
              key={"size" + value.target.instance}
              value={value}
              visual={visual}
              saving={saving}
              interaction={interaction}
            />
          )}
          <Source
            key={"source" + value.target.instance}
            instance={value.target.instance}
            map={map}
          />
          <div className="inspect-size">{dimensions(value.bounds)} px</div>
          <p>
            X {round(value.bounds.x)} &nbsp; Y {round(value.bounds.y)}
          </p>
          {value.text && <p>{value.text}</p>}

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
}: {
  value: Selection;
  zoom: number;
  onPoint: (x: number, y: number) => void;
}) {
  const v = value.observation;
  const clip = value.outline;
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
  return (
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
                  stroke="#2459ed"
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
  );
}

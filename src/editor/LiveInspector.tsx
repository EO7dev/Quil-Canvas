import type {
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
export function Inspector({
  value,
  lost,
  select,
}: {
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
          <div className="inspect-size">{dimensions(value.bounds)} px</div>
          <p>
            X {round(value.bounds.x)} &nbsp; Y {round(value.bounds.y)}
          </p>
          {value.text && <p>{value.text}</p>}
          <p>
            {value.target.site ? "Source marker present" : "No source marker"} ·
            Read only
          </p>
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

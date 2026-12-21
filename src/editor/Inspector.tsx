import {
  AlignStartVertical,
  AlignCenterVertical,
  AlignEndVertical,
  Code2,
  SlidersHorizontal,
  Check,
  RotateCcw,
} from "lucide-react";
import { alignments, limits } from "../engine/rules.mjs";
import type { Session } from "./useEditor";
export function Inspector({ session }: { session: Session }) {
  const {
    live,
    disabled,
    dirty,
    status,
    error,
    save,
    draft,
    retry,
    restore,
    align,
    patch,
    width,
    radius,
    saved,
    initial,
    id,
    props,
    persistent,
  } = session;
  return (
    <aside>
      <div className="heading">
        <SlidersHorizontal />
        Properties{" "}
        <span className="status">
          {!dirty && persistent && !error && !disabled && <Check />}
          {status}
        </span>
      </div>
      {error && (
        <div role="alert">
          {error}
          {session.unverified ? (
            <button onClick={session.recheck}>Verify again</button>
          ) : session.uncertain ? null : (
            <>
              <button onClick={() => save(draft, retry!)}>Retry</button>
              <button onClick={restore}>Discard draft</button>
            </>
          )}
        </div>
      )}
      <fieldset disabled={disabled || live}>
        <div className="row">
          <span>Alignment</span>
          <div className="choices">
            {[AlignStartVertical, AlignCenterVertical, AlignEndVertical].map(
              (Icon, n) => (
                <button
                  key={n}
                  aria-pressed={align === alignments[n]}
                  title={alignments[n]}
                  aria-label={alignments[n]}
                  onClick={() => {
                    patch("justify-self", alignments[n]);
                    void save();
                  }}
                >
                  <Icon />
                </button>
              ),
            )}
          </div>
        </div>
        {[
          ["Width", "width", ...limits.width, width],
          ["Radius", "border-radius", ...limits["border-radius"], radius],
        ].map(([label, p, min, max, v]) => (
          <label className="row" key={p}>
            <span>{label}</span>
            <input
              aria-label={String(label)}
              type="range"
              min={min}
              max={max}
              value={v}
              onPointerDown={(e) =>
                e.currentTarget.setPointerCapture(e.pointerId)
              }
              onChange={(e) => patch(String(p), e.currentTarget.value + "px")}
              onPointerUp={() => save()}
              onPointerCancel={restore}
              onLostPointerCapture={restore}
              onKeyUp={() => save()}
              onBlur={() => save()}
            />
            <output>{v}px</output>
          </label>
        ))}
      </fieldset>
      <div className="heading file">
        <Code2 />
        cards.css
        <button
          title="Reset both cards"
          disabled={disabled || dirty || saved === initial}
          onClick={() => save(initial)}
        >
          <RotateCcw />
          Reset
        </button>
      </div>
      <pre>
        <b>#{id}</b>
        {" {\n"}
        {Object.entries(props).map(([k, v]) => (
          <div key={k}>
            {" "}
            {k}: <strong>{String(v)}</strong>;
          </div>
        ))}
        {"}"}
      </pre>
    </aside>
  );
}

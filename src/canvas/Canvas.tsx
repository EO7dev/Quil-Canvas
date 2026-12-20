import { useState, useRef, useLayoutEffect } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { resize } from "../engine/geometry.mjs";
import type { Session } from "../editor/useEditor";
declare const FRAME: string;
export function Canvas({ session }: { session: Session }) {
  const {
    width,
    align,
    draft,
    index,
    select,
    disabled,
    dirty,
    live,
    patch,
    save,
    restore,
  } = session;
  const [scale, setScale] = useState(1),
    [zoom, setZoom] = useState(1);
  const holder = useRef<HTMLDivElement>(null),
    frame = useRef<HTMLIFrameElement>(null);
  const drag = useRef<{
    x: number;
    w: number;
    scale: number;
    alignment: string;
  } | null>(null);
  const left =
    align === "start" ? 0 : align === "end" ? 360 - width : (360 - width) / 2;
  function sync() {
    const sheet = frame.current?.contentDocument?.getElementById("rules");
    if (sheet) sheet.textContent = draft;
  }
  useLayoutEffect(sync, [draft]);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setScale(Math.min(1, entry.contentRect.width / 360)),
    );
    observer.observe(holder.current!);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === "Escape" && !disabled) {
        drag.current = null;
        restore();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  const s = scale * zoom;
  return (
    <div className="stage">
      <div className="bar">
        <span>
          Orbit <em>/</em> Cards
        </span>
        <button
          title="Toggle zoom"
          onClick={() => setZoom(zoom === 1 ? 0.8 : 1)}
        >
          {Math.round(100 * s)}%
        </button>
      </div>
      <div className="art">
        <div className="label">
          <button
            title="Previous card"
            disabled={disabled || dirty}
            onClick={() => select(1 - index)}
          >
            <ChevronLeft />
          </button>
          {index ? "Reserve" : "Operating"} <span>0{index + 1} / 02</span>
          <button
            title="Next card"
            disabled={disabled || dirty}
            onClick={() => select(1 - index)}
          >
            <ChevronRight />
          </button>
        </div>
        <div ref={holder} className="holder">
          <div className="mat" style={{ width: 360 * s, height: 216 * s }}>
            <iframe
              title="Orbit cards"
              ref={frame}
              srcDoc={FRAME}
              onLoad={sync}
              style={{
                transform: "scale(" + s + ")",
                top: -240 * index * s,
                pointerEvents: live ? "auto" : "none",
              }}
              tabIndex={live ? 0 : -1}
              inert={!live}
            />
          </div>
          {!live && (
            <div
              className="selection"
              style={{
                width: width * s,
                height: 184 * s,
                left: "calc(50% + " + (left - 180) * s + "px)",
                top: 16 * s,
              }}
            >
              <div className="size">{width} × 184</div>
              <button
                className={"handle " + (align === "end" ? "west" : "east")}
                disabled={disabled}
                title="Resize width"
                aria-label="Resize width"
                onPointerDown={(e) => {
                  if (!e.isPrimary || e.button !== 0) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  drag.current = {
                    x: e.clientX,
                    w: width,
                    scale: s,
                    alignment: align,
                  };
                }}
                onPointerMove={(e) => {
                  const d = drag.current;
                  if (d && e.currentTarget.hasPointerCapture(e.pointerId))
                    patch(
                      "width",
                      resize(d.w, e.clientX - d.x, d.scale, d.alignment) + "px",
                    );
                }}
                onPointerUp={() => {
                  if (drag.current) {
                    drag.current = null;
                    void save();
                  }
                }}
                onPointerCancel={() => {
                  if (drag.current) {
                    drag.current = null;
                    restore();
                  }
                }}
                onLostPointerCapture={() => {
                  if (drag.current) {
                    drag.current = null;
                    restore();
                  }
                }}
              />
            </div>
          )}
        </div>
      </div>
      <p>
        {live
          ? "Tap the eye on the card to reveal its digits."
          : "Drag the edge to resize within the grid cell."}
      </p>
    </div>
  );
}

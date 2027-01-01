import { useEffect, useRef, useState } from "react";
import type {
  StudioRuntime,
  SessionId,
} from "../../contracts/Quil-Engine-Contract";
import type { connectFrame } from "../engine/runtime/frame";
import {
  componentTools,
  motionTools,
  type TransportAction,
} from "../engine/inspection/component-tools";
type Link = ReturnType<typeof connectFrame>;
type Client = ReturnType<typeof componentTools>;
type State = Awaited<ReturnType<Client["describe"]>>;

// Playback only. A cursor move never authorizes a source operation.
export function PlaybackControls({
  api,
  session,
  link,
  instance,
  prepare,
}: {
  api: StudioRuntime;
  session: SessionId;
  link: Link;
  instance: string;
  prepare: () => Promise<boolean>;
}) {
  const [observed, showObserved] = useState<string[]>([]);
  const [state, setState] = useState<State>(),
    [error, setError] = useState("");
  const owner = useRef<Client | null>(null),
    lock = useRef(false),
    life = useRef(0);
  const transition = instance === "scenario";
  useEffect(() => {
    const client = componentTools(api, session, link.inspection, instance);
    owner.current = client;
    setState(undefined);
    setError("");
    return () => {
      life.current++;
      owner.current = null;
      void client.send({ op: "dispose" }).catch(() => {});
    };
  }, [api, session, link, instance]);
  async function traceSelection() {
    const client = owner.current,
      epoch = life.current;
    if (!client || lock.current) return;
    lock.current = true;
    try {
      const geometry = (await client.describe()).geometry;
      if (typeof geometry?.site !== "string") throw Error("No source anchor.");
      const scan = await client.source({ op: "scan", anchor: geometry.site });
      if (scan.state !== "indexed" || epoch !== life.current) return;
      const rows = scan.rows.filter((row) => row.probe && row.traces);
      const lines: string[] = [];
      for (const row of rows.slice(0, 8)) {
        const { observations } = await client.trace(row);
        if (epoch !== life.current) return;
        for (const [k, values] of Object.entries(observations ?? {})) {
          if (!Array.isArray(values)) continue;
          const data = values
            .map((x) => x.value)
            .filter((v) => ["number", "string", "boolean"].includes(typeof v));
          if (data.length)
            lines.push(String(row.name) + " · " + k + " = " + data.join(" → "));
        }
      }
      showObserved(
        lines.length
          ? lines
          : ["No dynamic scalar samples for this source anchor."],
      );
      setError("");
    } catch {
      if (epoch === life.current) setError("Source evidence is unavailable.");
    } finally {
      lock.current = false;
    }
  }
  async function act(action: TransportAction) {
    const client = owner.current,
      epoch = life.current;
    if (!client || lock.current) return;
    lock.current = true;
    try {
      if (!state?.id) {
        if (!(await prepare()) || epoch !== life.current) return;
        const info = await client.describe(),
          geometry = info.geometry;
        if (!geometry || epoch !== life.current) return;
        if (info.reduced)
          throw Error("Continuous preview is disabled by reduced motion.");
        const target = geometry.target;
        if (transition) await client.open({ target, transition: true });
        else {
          const tracks = Array.isArray(info.tracks)
            ? info.tracks.filter(
                (t) => t.driver === "browser" || t.driver === "motion",
              )
            : [];
          if (tracks.length)
            await client.open({
              target,
              targetIds: tracks.map((t) => t.id),
              windowMs: 5000,
            });
          else {
            if (!api.components)
              throw Error("No live animation found. Open local Studio to preview a source-defined animation.");
            if (typeof geometry.site !== "string")
              throw Error("No supported track or source anchor.");
            const scan = await client.source({
              op: "scan",
              kind: "motion",
              anchor: geometry.site,
            });
            if (epoch !== life.current) return;
            if (scan.state !== "indexed" || scan.total !== 1)
              throw Error(
                "Choose an element with one unambiguous motion definition.",
              );
            const row = scan.rows[0],
              p = row.props;
            if (
              !p ||
              row.spread ||
              row.many ||
              typeof row.name !== "string" ||
              row.name.split(".")[1] !== geometry.tag
            )
              throw Error("Cannot match this mount to a single motion target.");
            const from = p.initial ?? {
              scale: 1,
              opacity: Number(geometry.opacity),
            };
            const to = p.animate ?? p.whileHover ?? p.whileTap ?? p.whileFocus;
            if (
              !to ||
              typeof to !== "object" ||
              (geometry.transform !== "none" && !p.initial)
            )
              throw Error("This target needs an explicit starting state.");
            const simulation = motionTools.simulate(
              from,
              to,
              p.transition ?? {},
            );
            await client.open({ target, simulation });
          }
        }
      }
      const next = await client.send(action);
      if (epoch === life.current) {
        setState(next.id ? next : undefined);
        setError("");
      }
    } catch (e) {
      if (epoch === life.current) {
        if (!state?.id) await client.send({ op: "dispose" }).catch(() => {});
        if ((e as { code?: string }).code === "STALE_TARGET")
          setState(undefined);
        setError(e instanceof Error ? e.message : "Playback is unavailable.");
      }
    } finally {
      if (epoch !== life.current)
        await client.send({ op: "dispose" }).catch(() => {});
      lock.current = false;
    }
  }
  useEffect(() => {
    if (state?.state !== "playing") return;
    const timer = setInterval(() => void act({ op: "sample" }), 150);
    return () => clearInterval(timer);
  }, [state?.state, state?.epoch]);

  return (
    <div className="quil-playback">
      {!state?.id ? (
        <button onClick={() => void act({ op: "play" })}>
          {transition ? "Play transition" : "Play animation"}
        </button>
      ) : (
        <>
          <output>
            {state.isolated ? "Isolated preview" : "Live track"} ·{" "}
            {Math.round(state.timeMs ?? 0)} ms
          </output>
          <input
            aria-label="Playback position"
            type="range"
            min={0}
            max={state.durationMs}
            value={state.timeMs ?? 0}
            onChange={(e) =>
              void act({ op: "seek", ms: e.target.valueAsNumber })
            }
          />
          <button
            onClick={() =>
              void act({
                op:
                  state.state === "playing"
                    ? "pause"
                    : state.state === "finished"
                      ? "replay"
                      : "resume",
              })
            }
          >
            {state.state === "playing"
              ? "Pause playback"
              : state.state === "finished"
                ? "Play again"
                : "Resume playback"}
          </button>
          <button onClick={() => void act({ op: "replay" })}>Replay</button>
          <button onClick={() => void act({ op: "reverse" })}>Reverse</button>
          <button onClick={() => void act({ op: "step", fps: 60, frames: -1 })}>
            Previous frame
          </button>
          <button onClick={() => void act({ op: "step", fps: 60, frames: 1 })}>
            Next frame
          </button>
          <button
            aria-pressed={!!state.loop}
            onClick={() => void act({ op: "loop", enabled: !state.loop })}
          >
            Loop
          </button>
          <select
            aria-label="Playback speed"
            value={Number(state.rate)}
            onChange={(e) =>
              void act({ op: "rate", factor: Number(e.target.value) as 1 })
            }
          >
            {[0.1, 0.25, 0.5, 1, 2].map((n) => (
              <option value={n} key={n}>
                {n}×
              </option>
            ))}
          </select>
          {Array.isArray(state.tracks) && state.tracks.length > 1 && (
            <select
              aria-label="Solo track"
              value={String(state.solo ?? "")}
              onChange={(e) => {
                void act({ op: "solo", track: e.target.value || null });
              }}
            >
              <option value="">All tracks</option>
              {state.tracks.map((id, i) => (
                <option value={id} key={id}>
                  Track {i + 1}
                </option>
              ))}
            </select>
          )}
          <button onClick={() => void act({ op: "reset" })}>
            Reset playback
          </button>
        </>
      )}
      {!transition && !state?.id && api.components && (
        <button onClick={() => void traceSelection()}>Trace values</button>
      )}
      {observed.length > 0 && (
        <div aria-label="Observed source values">
          <b>Source samples</b>
          {observed.map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </div>
      )}
      {error && <p role="status">{error}</p>}
    </div>
  );
}

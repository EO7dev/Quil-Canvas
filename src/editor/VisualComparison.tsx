import { useEffect, useState } from "react";
import { Camera, Columns2, ScanLine } from "lucide-react";
import type { CodeHost } from "./CodeWorkspace";
import type {
  CodeEdit,
  VisualReview,
} from "../../contracts/Quil-Engine-Contract";
import "./comparison.css";
type Status = Extract<VisualReview, { label: string }>;
type Pair = Extract<VisualReview, { before: string }>;
export function VisualComparison({
  host: { session, api },
  edit,
  offline,
}: {
  host: CodeHost;
  edit?: CodeEdit;
  offline: boolean;
}) {
  const [status, setStatus] = useState<Status>(),
    [pair, show] = useState<Pair>(),
    [error, report] = useState("");
  const [width, resize] = useState(1440),
    [route, navigate] = useState(edit?.route || "/"),
    [id, choose] = useState(edit?.scenario || "");
  const [busy, wait] = useState(false),
    [slider, mode] = useState(false),
    [position, move] = useState(50);
  const item = status?.choices.find((c) => c.id === id);
  const version = item?.version;
  const invalid =
    !!id &&
    (!item ||
      item.route !== route ||
      (id === edit?.scenario &&
        edit?.scenarioVersion &&
        edit.scenarioVersion !== version));
  useEffect(() => {
    let alive = true,
      timer: number;
    async function poll() {
      const result = await api.visualReview!(session, "status").catch(
        () => null,
      );
      if (!alive) return;
      if (!result?.ok || !("choices" in result.value)) {
        show(undefined);
        setStatus(undefined);
        report(
          result?.ok && "error" in result.value
            ? result.value.error
            : "Visual review unavailable.",
        );
        return;
      }
      const next = result.value;
      setStatus(next);
      if (pair) {
        if (
          next.revision !== pair.revision ||
          (id &&
            !next.choices.some((c) => c.id === id && c.version === version))
        ) {
          show(undefined);
          report("This comparison is out of date. Capture the current source and state again.");
          return;
        }
        timer = window.setTimeout(poll, 2200);
      }
    }
    // The patch worker can be busy while the visual endpoint is healthy.
    // Hide the pair during a code outage and independently recheck its revision.
    if (busy) return;
    void poll();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [session, api, pair, offline, id, version, busy]);
  async function capture() {
    if (status?.next && !window.confirm("Run the baseline and current Next.js server code locally? Only continue if you trust both revisions and their dependencies.")) return;
    wait(true);
    report("");
    show(undefined);
    const result = await api.visualReview!(
      session,
      JSON.stringify({ width, route, id, version, approveNext: status?.next ? status.revision : undefined }),
    ).catch(() => null);
    if (!result?.ok || !("before" in result.value))
      report(
        result?.ok && "error" in result.value
          ? result.value.error
          : "Capture interrupted. Retry.",
      );
    else show(result.value);
    wait(false);
  }
  function clear() {
    show(undefined);
    report("");
  }
  return (
    <section className="qCompare" aria-label="Visual diff">
      <div>
        <strong>Visual diff</strong>
        <span>{status?.label} → current workspace</span>
        <button onClick={capture} disabled={busy || offline || !!invalid}>
          <Camera size={15} />
          {busy ? "Capturing…" : pair ? "Recapture" : "Capture"}
        </button>
      </div>
      <fieldset disabled={busy}>
        <input
          aria-label="Comparison route"
          value={route}
          onChange={(e) => {
            clear();
            navigate(e.target.value);
            choose("");
          }}
        />
        <select
          aria-label="Comparison state"
          value={id}
          onChange={(e) => {
            clear();
            choose(e.target.value);
            const state = status?.choices.find((c) => c.id === e.target.value);
            if (state) navigate(state.route);
          }}
        >
          <option value="">Default state</option>
          {id && !item && <option value={id}>Unavailable state</option>}
          {status?.choices.map((c) => (
            <option value={c.id} key={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Comparison viewport"
          value={width}
          onChange={(e) => {
            clear();
            resize(Number(e.target.value));
          }}
        >
          <option value={1440}>Desktop · 1440</option>
          <option value={768}>Tablet · 768</option>
          <option value={390}>Mobile · 390</option>
        </select>
      </fieldset>
      <span role="status">
        {invalid
          ? "State unavailable or changed. Choose another state."
          : error}
      </span>
      {pair && !offline && !invalid && (
        <>
          <div>
            <b>Before</b>
            <button aria-pressed={!slider} onClick={() => mode(false)}>
              <Columns2 size={14} />
              Side by side
            </button>
            <button aria-pressed={slider} onClick={() => mode(true)}>
              <ScanLine size={14} />
              Slider
            </button>
            <b>After</b>
          </div>
          <div
            className={slider ? "qSlide" : "qPair"}
            style={{ maxWidth: width * (slider ? 1 : 2) }}
          >
            <img
              alt="Before session edits"
              src={"data:image/png;base64," + pair.before}
            />
            <img
              alt="Current workspace"
              src={"data:image/png;base64," + pair.after}
              style={
                slider ? { clipPath: "inset(0 0 0 " + position + "%)" } : {}
              }
            />
            {slider && (
              <>
                <i style={{ left: position + "%" }} />
                <input
                  type="range"
                  aria-label="Before and after divider"
                  value={position}
                  onChange={(e) => move(Number(e.target.value))}
                />
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}

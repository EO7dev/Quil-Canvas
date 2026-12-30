import { useEffect, useState, useRef } from "react";
import { Sheet } from "./Workspace";
import type {
  StudioRuntime,
  SessionId,
} from "../../contracts/Quil-Engine-Contract";
import "./agents.css";
type Draft = {
  id: string;
  name: string;
  provider: string;
  route: string;
  files: string[];
  warnings: string[];
  url?: string;
  editing?: boolean;
  link?: string;
  states: { label: string; route: string; steps: unknown[]; expect?: string }[];
  prompt: string;
  verified?: string;
};
type Plan = {
  id: string;
  token: string;
  files: { path: string; diff: string }[];
};
type Status = {
  providers: { id: string; installed: boolean; name: string }[];
  preferred: string;
  drafts: Draft[];
  signals: string[];
  job?: string;
  problem?: string;
  undo?: string;
  target: string;
};
const tasks = [
  "New page",
  "Redesign page",
  "Redesign section",
  "New component",
  "Discover states",
  "Create state",
  "Edit state",
  "Change logic",
  "Refine variation",
];
export function Agents({
  api,
  session,
  context,
  path,
  close,
}: {
  api: NonNullable<StudioRuntime["agentWorkspace"]>;
  session: SessionId;
  context: string;
  path: string;
  close: () => void;
}) {
  const [s, set] = useState<Status>(),
    [provider, pick] = useState(""),
    [prompt, write] = useState(""),
    [kind, task] = useState(tasks[0]),
    [route, go] = useState(path),
    [parent, base] = useState(""),
    [count, num] = useState(1),
    [error, warn] = useState(""),
    [pending, wait] = useState(false),
    [plan, review] = useState<Plan>(),
    [width, resize] = useState(390),
    [handoff, show] = useState(""),
    [json, input] = useState(""),
    [shots, capture] = useState<
      Record<string, { label: string; image: string }[]>
    >({});
  const [stage, describe] = useState("");
  const active = useRef(false);
  async function call(action: string, fields: Record<string, unknown> = {}) {
    if (active.current) return;
    active.current = true;
    if (action !== "status") {
      wait(true);
      describe(({ preview:"Preparing preview and starting application…", edit:"Starting isolated editor…",
        verify:"Checking interactive states…", apply:"Saving reviewed files…", undo:"Restoring files…",
        review:"Preparing source comparison…" } as Record<string,string>)[action] ?? "Working…");
    }
    try {
      const result = await api(session, JSON.stringify({ action, ...fields }));
      if (!result.ok) throw Error(result.error.message);
      const data = JSON.parse(result.value);
      if (data.error) throw Error(data.error);
      if (action === "status" && data.status.problem) describe("");
      if (action === "apply" || action === "undo") {
        capture({});
        describe(action === "apply" ? "Saved to source. See all changed files in Code." : "Merge undone. Code history updated.");
      } else if (action !== "status") describe("");
      set(data.status);
      pick((p) => p || data.status.preferred);
      if (action !== "status") {
        review(data.plan);
        show(data.brief || "");
        if (data.draft)
          capture((old) => ({ ...old, [data.draft]: data.captures }));
        else if (
          ["edit", "stop", "apply", "undo", "discard", "review"].includes(
            action,
          )
        )
          capture((old) => ({ ...old, [String(fields.id)]: [] }));
        if (action === "discard" || action === "apply" || action === "import") {
          base("");
          input("");
        }
      }
      warn("");
    } catch (e) {
      describe("");
      warn((e as Error).message + (["apply","undo"].includes(action)
        ? " Check Code and the files before retrying." : " No merge requested. Existing drafts are retained."));
      review(undefined);
    } finally {
      active.current = false;
      wait(false);
    }
  }
  useEffect(() => {
    void call("status");
  }, [session]);
  useEffect(() => {
    if (!s?.job) return;
    const id = setInterval(() => void call("status"), 900);
    return () => clearInterval(id);
  }, [s?.job]);
  const request = { provider, prompt, kind, route, context, parent, count };
  const locked = pending || !!s?.job;
  return (
    <Sheet title="Agent workspace" close={close}>
      <div className="qa">
        <small>
          {context} · {s?.target}
        </small>
        <div className="qaRow">
          <select
            aria-label="Coding agent"
            disabled={locked}
            value={provider}
            onChange={(e) => pick(e.target.value)}
          >
            {s?.providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {p.installed ? "CLI detected" : "external only"}
              </option>
            ))}
          </select>
          <select
            aria-label="Agent task"
            value={kind}
            onChange={(e) => task(e.target.value)}
          >
            {tasks.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <input
            aria-label="Target route"
            value={route}
            onChange={(e) => go(e.target.value)}
          />
          <select
            aria-label="Starting point"
            value={parent}
            onChange={(e) => base(e.target.value)}
          >
            <option value="">Current session</option>
            {s?.drafts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </div>
        {!!s?.signals.length && (
          <details>
            <summary>State hints and registered scenarios</summary>
            {s.signals.map((t) => (
              <button
                key={t}
                onClick={() => {
                  task("Edit state");
                  write((p) => p + " " + t + " ");
                }}
              >
                {t}
              </button>
            ))}
          </details>
        )}
        <textarea
          aria-label="Agent request"
          placeholder="Describe the interaction, data flow and states you want…"
          value={prompt}
          onChange={(e) => write(e.target.value)}
        />
        <small>
          Generate sends the request and project source context to the selected
          local CLI. Use trusted agents and projects only. Drafts expire when
          the preview stops.
        </small>
        <div className="qaRow">
          <select
            aria-label="Variations"
            value={count}
            onChange={(e) => num(+e.target.value)}
          >
            {[1, 2, 3].map((n) => (
              <option key={n} value={n}>
                {n} variation{n === 1 ? "" : "s"}
              </option>
            ))}
          </select>
          <button
            className="qprimary"
            disabled={
              locked ||
              !prompt.trim() ||
              !s?.providers.find((p) => p.id === provider)?.installed
            }
            onClick={() => void call("generate", request)}
          >
            Generate
          </button>
          <button disabled={locked} onClick={() => void call("brief", request)}>
            Prepare external handoff
          </button>
          {s?.job && (
            <button onClick={() => void call("cancel")}>Cancel</button>
          )}
          {s?.undo && (
            <button
              disabled={locked}
              onClick={() =>
                confirm("Restore the previous source files?") &&
                void call("undo", { token: s.undo })
              }
            >
              Undo last merge
            </button>
          )}
        </div>
        <output aria-live="polite">
          {error || s?.job || stage || s?.problem}
        </output>
        {error && (
          <button onClick={() => void call("status")}>Refresh status</button>
        )}
        {handoff && (
          <>
            <small>
              Send this brief to your agent. Review any project context before
              sharing.
            </small>
            <textarea
              readOnly
              value={handoff}
              onFocus={(e) => e.target.select()}
            />
            <textarea
              className="qa-json"
              aria-label="Agent response"
              placeholder="Paste the agent’s JSON proposal"
              value={json}
              onChange={(e) => input(e.target.value)}
            />
            <button
              disabled={locked || !json}
              onClick={() => void call("import", { ...request, json })}
            >
              Import proposal
            </button>
          </>
        )}

        {!!s?.drafts.length && (
          <div className="qaRow">
            <strong>Compare variations</strong>
            {[390, 768, 1440].map((n) => (
              <button
                key={n}
                aria-pressed={width === n}
                onClick={() => resize(n)}
              >
                {n}px
              </button>
            ))}
          </div>
        )}
        <div className="qaBoards">
          {s?.drafts.map((d) => (
            <section key={d.id} style={{ width: d.url ? width + 26 : 330 }}>
              <strong>{d.name}</strong>
              <small>
                {d.provider} · {d.route}
              </small>
              <p>{d.prompt}</p>
              {d.files.map((f) => (
                <code key={f}>{f}</code>
              ))}
              {d.warnings.map((w) => (
                <small key={w}>{w}</small>
              ))}
              <div className="qaRow">
                <button
                  disabled={locked || d.editing}
                  onClick={() => void call("review", { id: d.id })}
                >
                  Review changes
                </button>
                <button
                  disabled={locked || d.editing}
                  onClick={() => {
                    base(d.id);
                    task("Refine variation");
                    go(d.route);
                    write("");
                  }}
                >
                  Refine
                </button>
                {(d.url || d.editing) && (
                  <button
                    disabled={locked}
                    onClick={() => void call("stop", { id: d.id })}
                  >
                    Stop and retain edits
                  </button>
                )}
                <button
                  disabled={locked || d.editing}
                  onClick={() =>
                    confirm("Discard this draft?") &&
                    void call("discard", { id: d.id })
                  }
                >
                  Discard
                </button>
              </div>
              {d.link && (
                <a target="_blank" rel="noreferrer" href={d.link}>
                  Open isolated editor in a new tab
                </a>
              )}
              {d.states.length > 0 && (
                <details>
                  <summary>State recipes</summary>
                  <pre>{JSON.stringify(d.states, null, 2)}</pre>
                </details>
              )}
              {d.url && <Board draft={d} width={width} />}
              {d.verified && (
                <>
                  <small>{d.verified}</small>
                  <button
                    disabled={locked || d.editing}
                    onClick={() => void call("captures", { id: d.id })}
                  >
                    View checked states
                  </button>
                </>
              )}
              {shots[d.id]?.map((x, i) => (
                <details key={i}>
                  <summary>{x.label} · captured</summary>
                  <img
                    width="100%"
                    alt={x.label}
                    src={"data:image/jpeg;base64," + x.image}
                  />
                </details>
              ))}
            </section>
          ))}
        </div>
        {plan && (
          <section>
            <strong>Review before running or merging</strong>
            {plan.files.map((f) => (
              <details key={f.path}>
                <summary>{f.path}</summary>
                <pre>{f.diff}</pre>
              </details>
            ))}
            <small>
              Preview runs project code locally and can contact real services.
              Merge updates only the displayed files in {s?.target}.
            </small>
            <div className="qaRow">
              {(["preview", "edit", "verify", "apply"] as const).map((a, i) => (
                <button
                  key={a}
                  disabled={locked}
                  onClick={() =>
                    confirm(
                      a === "apply"
                        ? "Merge the reviewed changes into " + s?.target + "?"
                        : "Run this trusted draft locally?",
                    ) && void call(a, { id: plan.id, token: plan.token, width })
                  }
                >
                  {
                    [
                      "Preview artboard",
                      "Edit in Quil",
                      "Check states",
                      "Merge selection",
                    ][i]
                  }
                </button>
              ))}
            </div>
          </section>
        )}
      </div>
    </Sheet>
  );
}
function Board({ draft: d, width }: { draft: Draft; width: number }) {
  const [state, choose] = useState(-1);
  const frame = useRef<HTMLIFrameElement>(null);
  const [attempt, retry] = useState(0);
  const [health, report] = useState("loading");
  useEffect(() => {
    const origin = new URL(d.url!).origin, id = crypto.randomUUID();
    let deadline = Date.now() + 20000;
    report("loading");
    function receive(e: MessageEvent) {
      if (e.origin !== origin || e.source !== frame.current?.contentWindow ||
          e.data?.kind !== "quil-draft-state" || e.data.id !== id) return;
      if (e.data.state === "ready") {
        deadline = Date.now() + 10000;
        report("ready");
      } else if (e.data.state === "failed") report("failed");
      else if (Date.now() < deadline) report("loading");
    }
    window.addEventListener("message", receive);
    const timer = setInterval(() => {
      if (Date.now() >= deadline) report("failed");
      frame.current?.contentWindow?.postMessage({kind:"quil-draft-probe",id},origin);
    }, 800);
    return () => {
      clearInterval(timer);
      window.removeEventListener("message", receive);
    };
  }, [attempt, state, d.url]);
  const selected = d.states[state];
  const route = selected?.route ?? d.route;
  return (
    <>
      <div className="qaRow">
        <button onClick={() => choose(-1)}>Default</button>
        {d.states.map((x, i) => (
          <button key={x.label} onClick={() => choose(i)}>
            {x.label}
          </button>
        ))}
      </div>
      {selected?.steps.length > 0 && (
        <small>
          Start from this route and follow the state recipe, or run Check states
          for a capture.
        </small>
      )}
      <small role="status">{health === "ready" ? "Ready to compare" :
        health === "loading" ? "Waiting for React to render…" :
        "No visible React view. Retry this draft or stop it and review its dependencies. Source unchanged by preview."}</small>
      {health === "failed" && <button onClick={() => retry(n => n + 1)}>Retry this preview</button>}
      <iframe
        hidden={health === "failed"}
        ref={frame}
        key={state + ":" + attempt}
        style={{ position: "static", width, height: 660 }}
        title={d.name}
        width={width}
        height={660}
        sandbox="allow-scripts allow-same-origin allow-forms"
        referrerPolicy="no-referrer"
        src={d.url + route}
      />
    </>
  );
}

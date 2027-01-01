import { previewProfile } from "../engine/project/frameworks";
import { useEffect, useRef, useState } from "react";
import { LivePreview } from "./LivePreview";
import { ArrowRight, FolderOpen, LoaderCircle, Code2, Terminal, Check } from "lucide-react";
import type {
  Catalog,
  Project,
  Task,
  StudioProjects,
  LiveServer,
  LaunchReview,
} from "../../contracts/Quil-Engine-Contract";
declare global {
  interface Window {
    quilProjects?: StudioProjects;
  }
}

export function ProjectPicker() {
  const api = window.quilProjects;
  const modal = useRef<HTMLDialogElement>(null);
  const [projects, setProjects] = useState<readonly Project[]>([]);
  const [current, setCurrent] = useState<Catalog>();
  const [stale, setStale] = useState(false);
  // A second change while stale must still wake the preview's scan effect.
  const [changeVersion, setChangeVersion] = useState(0);
  const [error, setError] = useState("");
  const [connection, setConnection] = useState("");
  const [installed, setInstalled] = useState(false);
  const [progress, setProgress] = useState("");
  const [busy, setBusy] = useState(false);
  const [review, setReview] = useState<LaunchReview>(),
    [server, setServer] = useState<LiveServer>(),
    [origin, setOrigin] = useState("");
  const runtime = api?.runtime;
  const preview = current && previewProfile(current.framework);
  const [connectedPreview, setConnectedPreview] = useState<string | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const changed = useRef(new Set<string>());
  useEffect(
    () =>
      api?.listen(
        (id) => {
          changed.current.add(id);
          setReview(undefined);
          if (current?.id === id) {
            setStale(true);
            setChangeVersion(n => n + 1);
          }
        },
        (message) => {
          setConnection(message);
          if (message && current) setStale(true);
        },
        setConnectedPreview,
      ),
    [api, current],
  );
  if (!api) return null;
  async function run<T>(request: () => Task<T>, success: (data: T) => void | Promise<void>, stage = "Checking workspace…") {
    setProgress(stage);
    setBusy(true);
    setError("");
    try {
      const result = await request();
      if (result.ok) await success(result.value);
      else if (result.error.code !== "CANCELLED") {
        if (
          result.error.code === "BRIDGE_UNAVAILABLE" ||
          result.error.code === "BUSY"
        )
          setUncertain(true);
        if (current) setStale(true);
        setError(result.error.message + " " + result.error.nextAction);
      }
    } catch {
      setReview(undefined);setUncertain(true);if(current)setStale(true);
      setError("Local connection lost. Reopen Quil.");
    } finally {
      setBusy(false);
    }
  }
  function open(server: LiveServer) {
    setUncertain(false);
    setReview(undefined);
    modal.current?.close();
    setServer(server);
  }
  function display(c: Catalog) {
    setReview(undefined);
    setCurrent(c);
    setStale(changed.current.has(c.id));
  }
  function choose() {
    setReview(undefined);
    if (!modal.current?.open) modal.current?.showModal();
    return run(
      () => api!.choose(),
      (items) => {
        setProjects(items);
        setCurrent(undefined);
        changed.current.clear();
      },
    );
  }
  function close() {
    if (connection && !busy) {
      modal.current?.close();
      return;
    }
    if (!busy)
      void run(
        () => api!.close(),
        () => {
          setProjects([]);
          setCurrent(undefined);
          modal.current?.close();
        },
      );
  }
  return (
    <>
      {server && runtime && current && (
        <LivePreview
          api={runtime}
          server={server}
          catalog={current}
          connection={connection}
          stale={stale}
          changeVersion={changeVersion}
          onStop={() => {
            setServer(undefined);
            setReview(undefined);
            modal.current?.showModal();
          }}
          onRescan={async () => {
            changed.current.delete(current.id);
            const result = await api.rescan(current.id);
            if (!result.ok) return result.error;
            display(result.value);
            return null;
          }}
        />
      )}
      <button className="start-cta" onClick={choose} disabled={busy || !!connection}>
        <FolderOpen />
        {connection ? "Connection lost" : "Open project"} <ArrowRight/>
      </button>
      {connection&&!server&&<p role="alert">{connection} Restart Quil Connect to open a new session.</p>}
      <dialog
        className="projects"
        ref={modal}
        aria-label="Project discovery"
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
      >
        <div className="discovery-progress"><span><Code2/>Application</span><span data-on={!!current}><Terminal/>Script</span><span data-on={!!review}><Check/>Review</span></div>
        <header>
          <strong>{current?.label ?? "Choose an application"}</strong>
          <button disabled={busy} onClick={close}>
            {connection ? "Dismiss" : "Close"}
          </button>
        </header>
        <p>
          {runtime
            ? "Inspect reads project files. Review shows the launch command. Approve and start runs trusted project code locally and opens the editor."
            : "Read-only discovery. The canvas still shows the demo."}
        </p>
        {connection && (
          <p role="alert">
            {connection} Dismissing this window cannot confirm release. Stop the
            runtime to revoke access.
          </p>
        )}
        {error && !(connection && error.startsWith(connection)) && (
          <p role="alert">{error}</p>
        )}
        {busy && <p role="status"><LoaderCircle className="spin"/> {progress}</p>}
        {!current && !installed && api.setup && (
          <section>
            <strong>Set up design session dependencies</strong>
            <p>Run npm {api.setup.mode} --ignore-scripts in this session’s npm project.
            {api.setup.mode === "install" ? " This may create a package lockfile." : " This replaces session dependencies."} Only install trusted packages.</p>
            <button disabled={busy} onClick={()=>{
              if (!confirm("Install dependencies in this design session?")) return;
              void run(api.setup!.run,()=>{setInstalled(true);return choose()});
            }}>Install dependencies</button>
          </section>
        )}
        {!current&&!busy&&!error&&!projects.length&&<p role="status">No applications found. Check the folder and its package.json file.</p>}
        {!current &&
          projects.map((p) => (
            <section key={p.id}>
              <strong>{p.label}</strong>
              <p>
                {p.framework} · {p.scripts.join(", ") || "No scripts"}
              </p>
              {p.warnings.map((w) => (
                <p key={w}>{w}</p>
              ))}
              {(p.managers.length ? p.managers : [undefined]).map((m) => (
                <button
                  key={m ?? "inspect"}
                  disabled={busy}
                  onClick={() => {
                    changed.current.delete(p.id);
                    void run(() => api.select(p.id, m), display);
                  }}
                >
                  Inspect {m ?? "workspace"}
                </button>
              ))}
            </section>
          ))}
        {current && (
          <>
            <div>
              <button disabled={busy} onClick={() => api.setup && !installed ? void choose() : setCurrent(undefined)}>
                Applications
              </button>
              <button
                disabled={busy}
                onClick={() => {
                  changed.current.delete(current.id);
                  void run(() => api.rescan(current.id), display);
                }}
              >
                Rescan
              </button>
            </div>
            {runtime &&
              (preview ||
                current.framework === "other" ||
                current.framework === "unknown") && (
                <section>
                  <strong>Live preview</strong>
                  {(uncertain || connectedPreview === current.id) && (
                    <button
                      disabled={busy || !!connection}
                      onClick={() =>
                        void run(() => runtime.recover(current.id), open)
                      }
                    >
                      {uncertain ? "Recover preview" : "Open connected preview"}
                    </button>
                  )}
                  {preview && (
                    <p>
                      Only start projects you trust. {preview.label} runs
                      project code and plugins with your local permissions.
                    </p>
                  )}
                  {preview &&
                    current.scripts.map((name) => (
                      <button
                        key={name}
                        disabled={busy || stale || !!connection}
                        onClick={() => {
                          setReview(undefined);
                          void run(
                            () => runtime.review(current.id, name),
                            setReview, "Reviewing the development script…",
                          );
                        }}
                      >
                        Review {name}
                      </button>
                    ))}
                  {review && (
                    <div>
                      <p>
                        {review.label} · {review.manager} · {review.script} ·{" "}
                        {review.manifest.slice(0, 10)}
                      </p>
                      <p>{runtime.designBranch
                        ? "Edits go to the separate design worktree on " + runtime.designBranch + "."
                        : "Edits write directly to this project. Save your current work before editing."}</p>
                      {!runtime.components && <p>Globals and component controls are unavailable on this connection. Use a current local Studio session for these tools.</p>}
                      {review.next && <p>
                        Launch with {review.next.compiler} at {review.next.home}. Inspect mounted elements.
                        Edit only verified project sources.
                        {review.next.packages.length>0 && " Read-only packages include "+review.next.packages.join(", ")+ "."}
                        {review.next.comparison==="disabled" ? " Database preview. Agent previews and comparisons are disabled." : " Comparisons use separate snapshots."}
                      </p>}
                      <button
                        disabled={busy || stale || !!connection}
                        onClick={() => {
                          setReview(undefined);
                          void run(
                            () => runtime.launch(current.id, review.grant),
                            open, "Starting application… The editor opens when the server responds.",
                          );
                        }}
                      >
                        Approve and start
                      </button>
                    </div>
                  )}
                  {current.framework === "next" ? (
                    <p>
                      The Next.js preview uses the approved compiler in a temporary
                      copy of indexed code and supported configuration. It excludes
                      local environment files and unindexed assets. Only approve trusted
                      code. It runs with your local permissions and can access approved services.
                    </p>
                  ) : (
                    <>
                      <p>
                        Connect a local server. Without the Quil plugin, you can
                        only interact with the app.
                      </p>
                      <input
                        aria-label="Server origin"
                        placeholder={
                          preview?.exampleOrigin ?? "http://127.0.0.1:5173"
                        }
                        value={origin}
                        onChange={(e) => setOrigin(e.target.value)}
                      />
                      <button
                        disabled={!origin || busy || stale || !!connection}
                        onClick={() => {
                          setReview(undefined);
                          void run(
                            () => runtime.attach(current.id, origin),
                            open,
                          );
                        }}
                      >
                        Attach server
                      </button>
                    </>
                  )}
                </section>
              )}
            {stale && (
              <p role="status">
                Files changed. Rescan to refresh this snapshot.
              </p>
            )}
            <p>
              {current.files} file{current.files === 1 ? "" : "s"} ·{" "}
              {current.components.length} component candidate
              {current.components.length === 1 ? "" : "s"} ·{" "}
              {current.states.length} state hint
              {current.states.length === 1 ? "" : "s"} ·{" "}
              {current.animations.length} motion hint
              {current.animations.length === 1 ? "" : "s"}
            </p>
            {current.warnings.map((w) => (
              <p key={w}>{w}</p>
            ))}
            {!!current.missing.length && (
              <p>
                Missing or unverified dependencies —{" "}
                {current.missing.join(", ")}
              </p>
            )}
            <details>
              <summary>Technologies</summary>
              {current.technologies.join(", ")}
            </details>
            <h3>Potential pages</h3>
            {current.pages.length === 0 && (
              <p>No supported route declarations found.</p>
            )}
            {current.pages.map((p) => (
              <p key={p.id}>
                {p.pattern ?? "Computed route"}
                {p.unresolved ? " · unresolved" : ""}
              </p>
            ))}
            <details>
              <summary>Components</summary>
              {current.components.map((c) => (
                <p key={c.id}>
                  {c.name} · {c.coverage}
                </p>
              ))}
            </details>
            <details>
              <summary>
                Unresolved evidence ({current.unresolved.length})
              </summary>
              {current.unresolved.map((u) => (
                <p key={u}>{u}</p>
              ))}
            </details>
          </>
        )}
        <button disabled={busy} onClick={choose}>
          {window.quil ? "Choose another folder" : "Check folder again"}
        </button>
      </dialog>
    </>
  );
}

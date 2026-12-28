import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Code2, ArrowLeft } from "lucide-react";
import type {
  SessionId,
  StudioRuntime,
} from "../../contracts/Quil-Engine-Contract";
import type { CodeFile, CodePatch } from "../../contracts/Quil-Engine-Contract";
import { DiffViewer } from "./DiffViewer";
import { ChangedFiles } from "./ChangedFiles";
import { ChangeDetails } from "./ChangeDetails";
import "./code.css";
import { VisualComparison } from "./VisualComparison";
export type CodeHost = {
  api: StudioRuntime;
  session: SessionId;
  route?: (path: string, state?: string, version?: string) => void;
};
export function CodeTab({
  host,
  locked,
  preview,
  change,
}: {
  host: CodeHost;
  locked: boolean;
  preview: boolean;
  change: (v: boolean) => void;
}) {
  const [open, show] = useState(false),
    [count, setCount] = useState<number>(),
    [offline, fail] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [files, setFiles] = useState<CodeFile[]>(),
    [id, pick] = useState(""),
    [edit, select] = useState(""),
    [split, layout] = useState(false);
  const [view, render] = useState<{ key: string; patch: CodePatch }>();
  const file =
    files?.find((f) => f.id === id) ??
    files?.find((f) => f.changed) ??
    files?.[0];
  const key = file ? file.id + (edit ? ":" + edit : "") : "";
  const expected =
    file?.history.find((e) => e.id === edit) ?? file?.history.at(-1);
  const patch =
    view?.key === key && view.patch.revision === expected?.after
      ? view.patch
      : undefined;
  const { api, session } = host;
  useLayoutEffect(() => {
    if (open) {
      const d = dialog.current!;
      d.showModal();
      return () => d.close();
    }
  }, [open]);
  useEffect(() => {
    let alive = true,
      timer: number;
    async function poll() {
      try {
        const response = await api.code!(session, open ? "list" : "count");
        if (!alive) return;
        if (!response.ok) throw Error();
        if ("count" in response.value) setCount(response.value.count);
        else if ("files" in response.value) {
          const items = response.value.files;
          setFiles(items);
          setCount(items.filter((f) => f.changed).length);
          if (key) {
            const detail = await api.code!(session, key);
            if (!alive) return;
            if (!detail.ok || !("rows" in detail.value)) throw Error();
            render({ key, patch: detail.value });
          }
        } else throw Error();
        fail(false);
      } catch {
        if (alive) fail(true);
      } finally {
        if (alive) timer = window.setTimeout(poll, open ? 2200 : 1600);
      }
    }
    void poll();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [api, session, key, open, locked]);
  const comparison = api.visualReview && (
    <VisualComparison key={key} host={host} edit={expected} offline={offline} />
  );
  function exit(mode = preview) {
    show(false);
    if (mode !== preview) change(mode);
  }
  return (
    <>
      <button
        disabled={locked}
        aria-label="Code"
        aria-pressed={open}
        onClick={() => {
          select("");
          pick("");
          render(undefined);
          setFiles(undefined);
          show(true);
        }}
      >
        <Code2 />
        Code {offline ? "?" : count ? count : ""}
      </button>
      {open &&
        createPortal(
          <dialog
            className="qc"
            ref={dialog}
            aria-label="Code review"
            onKeyDown={(e) => e.stopPropagation()}
            onCancel={(e) => {
              e.preventDefault();
              e.stopPropagation();
              exit();
            }}
          >
            <header>
              <button onClick={() => exit()}>
                <ArrowLeft size={16} /> Back
              </button>
              <nav>
                <button onClick={() => exit(false)}>Design</button>
                <button onClick={() => exit(true)}>Preview</button>
                <button aria-pressed="true">Code {count || ""}</button>
              </nav>
              <span>{api.designBranch ?? "Read only · Session"}</span>
            </header>
            {offline && (
              <div role="alert">
                Review unavailable. Displayed changes may be stale. Check the
                connector and pending recovery. Retrying…
              </div>
            )}
            {!file ? (
              <div className="qcEmpty">
                {!files
                  ? "Loading changes…"
                  : api.designBranch
                    ? "No edits recorded since connecting. Use --diff to review earlier session changes."
                    : "No saved edits in this session."}
                {files && comparison}
              </div>
            ) : (
              <main>
                <ChangedFiles
                  files={files!}
                  active={file.id}
                  select={(f) => {
                    pick(f);
                    select("");
                  }}
                />
                <article>
                  <header>
                    <strong title={file.path}>{file.path}</strong>
                    <nav>
                      {["Inline", "Split"].map((v, i) => (
                        <button
                          key={v}
                          aria-pressed={split === !!i}
                          onClick={() => layout(!!i)}
                        >
                          {v}
                        </button>
                      ))}
                    </nav>
                  </header>
                  {(file.disk !== "current" ||
                    (patch && patch.disk !== "current")) && (
                    <div role="alert">
                      File changed outside Quil or is unavailable. Showing the
                      last saved snapshot.
                    </div>
                  )}
                  {file.mixed && !edit && (
                    <div role="alert">
                      Includes outside edits between saves. Select an individual
                      edit to isolate Quil’s changes.
                    </div>
                  )}
                  {patch?.limited && (
                    <div role="alert">
                      Diff exceeds review limits. Some changes are omitted.
                    </div>
                  )}
                  {patch && split && (
                    <div className="qcLabels">
                      <span>Before</span>
                      <span>After</span>
                    </div>
                  )}
                  {!patch ? (
                    <div className="qcEmpty">Loading diff…</div>
                  ) : patch.added === 0 && patch.removed === 0 ? (
                    <div className="qcEmpty">Restored to session baseline.</div>
                  ) : (
                    <DiffViewer key={key + split} patch={patch} split={split} />
                  )}
                  {comparison}
                </article>
                <ChangeDetails
                  file={file}
                  edit={edit}
                  select={select}
                  back={(item) => {
                    if (item.route)
                      host.route?.(
                        item.route,
                        item.scenario,
                        item.scenarioVersion,
                      );
                    exit(false);
                  }}
                />
              </main>
            )}
          </dialog>,
          document.body,
        )}
    </>
  );
}

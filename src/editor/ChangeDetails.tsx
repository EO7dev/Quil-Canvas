import type { CodeFile } from "../../contracts/Quil-Engine-Contract";
export function ChangeDetails({
  file,
  edit,
  select,
  back,
}: {
  file: CodeFile;
  edit: string;
  select: (id: string) => void;
  back: (item: CodeFile["history"][number]) => void;
}) {
  const e = file.history.find((e) => e.id === edit) ?? file.history.at(-1)!;
  return (
    <aside>
      <h3>{edit ? "Selected edit" : "Latest edit"}</h3>
      <section className="qcMeta">
        <strong>{e.property ?? "Source change"}</strong>
        {e.initial !== undefined && (
          <div>
            {e.initial} → {e.value}
          </div>
        )}
        <div>{[e.tag, e.scope, e.origin].filter(Boolean).join(" · ")}</div>
        {e.route && <div>{e.route}</div>}
        {e.scenario && <div>{e.scenario}</div>}
        <div>
          {e.verified ? "Verified at save" : "Saved · render unverified"}
        </div>
        <button onClick={() => back(e)}>Return to canvas</button>
      </section>
      <h3>History · {file.history.length}</h3>
      <button aria-pressed={!edit} onClick={() => select("")}>
        Session changes
      </button>
      {[...file.history].reverse().map((item) => (
        <button
          key={item.id}
          aria-pressed={edit === item.id}
          onClick={() => select(item.id)}
        >
          <span>
            {item.intent === "edit"
              ? (item.property ?? "Source edit")
              : item.intent === "undo"
                ? "Undo"
                : "Redo"}
            <small>
              {item.origin} · {new Date(item.at).toLocaleTimeString()}
            </small>
          </span>
        </button>
      ))}
    </aside>
  );
}

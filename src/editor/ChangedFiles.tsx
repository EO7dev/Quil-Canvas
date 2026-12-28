import { FileCode2 } from "lucide-react";
import type { CodeFile } from "../../contracts/Quil-Engine-Contract";
export function ChangedFiles({
  files,
  active,
  select,
}: {
  files: CodeFile[];
  active?: string;
  select: (id: string) => void;
}) {
  return (
    <aside>
      {[true, false].map((changed) => {
        const group = files
          .filter((f) => f.changed === changed)
          .sort((a, b) => a.path.localeCompare(b.path));
        if (!group.length) return null;
        return (
          <section key={String(changed)}>
            <h3>
              {changed ? "Changed files" : "Restored"} · {group.length}
            </h3>
            {group.map((f) => {
              const parts = f.path.split("/"),
                name = parts.pop();
              return (
                <button
                  key={f.id}
                  aria-pressed={active === f.id}
                  onClick={() => select(f.id)}
                  title={f.path}
                >
                  <FileCode2 size={16} />
                  <span>
                    {name}
                    <small>{parts.join("/") || "Project root"}</small>
                  </span>
                  {f.disk !== "current" || f.mixed ? (
                    <strong>!</strong>
                  ) : (
                    f.added !== undefined && (
                      <small>
                        <em>+{f.added}</em> −{f.removed}
                      </small>
                    )
                  )}
                </button>
              );
            })}
          </section>
        );
      })}
    </aside>
  );
}

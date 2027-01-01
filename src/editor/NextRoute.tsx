import { useState } from "react";
import { FileText } from "lucide-react";
import { resolveNextPath } from "../engine/project/frameworks";

export function NextRoute({
  pattern,
  open,
}: {
  pattern: string;
  open: (path: string) => void;
}) {
  const [expanded, toggle] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  const params = pattern
    .split("/")
    .filter((s) => s.startsWith(":") || s.startsWith("*"));
  const path = resolveNextPath(pattern, values);
  return (
    <>
      <button aria-expanded={expanded} onClick={() => toggle(!expanded)}>
        <FileText />
        {pattern}
      </button>
      {expanded && (
        <form
          className="next-path"
          onSubmit={(e) => {
            e.preventDefault();
            if (path) open(path);
          }}
        >
          {params.map((p) => (
            <label key={p}>
              {p === "*" ? "Path" : p === "*?" ? "Path (optional)" : p.slice(1)}
              <input
                value={values[p] ?? ""}
                placeholder={p.startsWith("*") ? "guides/start" : "42"}
                onChange={(e) => setValues({ ...values, [p]: e.target.value })}
              />
            </label>
          ))}
          <button disabled={!path}>Open {path ?? "route"}</button>
        </form>
      )}
    </>
  );
}

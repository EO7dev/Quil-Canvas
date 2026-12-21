import { ProjectPicker } from "./ProjectPicker";
import { Undo2, Redo2, MousePointer2, Play } from "lucide-react";
import type { Session } from "./useEditor";
export function Toolbar({ session }: { session: Session }) {
  const { live, setLive, disabled, dirty, undo, redo, save } = session;
  return (
    <nav>
      <div className="brand">
        <i />
        Quil
      </div>
      <ProjectPicker />
      <div className="modes">
        {["Edit", "Interact"].map((label, i) => (
          <button
            key={label}
            disabled={disabled || dirty}
            aria-pressed={live === !!i}
            onClick={() => setLive(!!i)}
          >
            {i ? <Play /> : <MousePointer2 />}
            {label}
          </button>
        ))}
      </div>
      <div>
        <button
          title="Undo"
          disabled={disabled || dirty || !undo.length}
          onClick={() => save(undo.at(-1), "undo")}
        >
          <Undo2 />
        </button>
        <button
          title="Redo"
          disabled={disabled || dirty || !redo.length}
          onClick={() => save(redo.at(-1), "redo")}
        >
          <Redo2 />
        </button>
      </div>
    </nav>
  );
}

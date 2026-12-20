import { ids } from "../engine/rules.mjs";
import { useState, useRef } from "react";
import { read, edit } from "../engine/stylesheet.mjs";
import { persistent, project } from "../storage/project";
// One session coordinates the canvas, the inspector and disk updates.
export function useEditor(initial: string) {
  const [saved, setSaved] = useState(initial),
    [draft, setDraft] = useState(initial);
  const [index, select] = useState(0),
    [live, setLive] = useState(false);
  const [error, fail] = useState(""),
    [busy, setBusy] = useState(false);
  const [undo, back] = useState<string[]>([]),
    [redo, forward] = useState<string[]>([]);
  const [retry, pending] = useState<"edit" | "undo" | "redo" | null>(null);
  const last = useRef(initial),
    lock = useRef(false);
  const id = ids[index],
    props = read(draft, id),
    width = parseInt(props.width),
    radius = parseInt(props["border-radius"]),
    align = props["justify-self"];
  const disabled = busy || !!error;
  const dirty = saved !== draft;
  const patch = (prop: string, value: string) => {
    if (lock.current || error) return;
    last.current = edit(last.current, id, prop, value);
    setDraft(last.current);
  };
  function restore() {
    last.current = saved;
    setDraft(saved);
    fail("");
    pending(null);
  }
  async function save(
    next = last.current,
    mode: "edit" | "undo" | "redo" = "edit",
  ) {
    if (lock.current || !next || next === saved) return;
    lock.current = true;
    setBusy(true);
    last.current = next;
    setDraft(next);
    try {
      await project.save(saved, next);
      back(mode === "undo" ? undo.slice(0, -1) : [...undo.slice(-99), saved]);
      forward(
        mode === "undo"
          ? [...redo, saved]
          : mode === "redo"
            ? redo.slice(0, -1)
            : [],
      );
      setSaved(next);
      fail("");
      pending(null);
    } catch (e) {
      fail(String(e));
      pending(mode);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const status = error
    ? "Unsaved"
    : busy
      ? "Saving…"
      : dirty
        ? "Editing"
        : persistent
          ? "Saved locally"
          : "Session only";

  return {
    initial,
    saved,
    draft,
    live,
    setLive,
    index,
    select,
    disabled,
    dirty,
    status,
    persistent,
    error,
    retry,
    restore,
    patch,
    save,
    id,
    props,
    width,
    radius,
    align,
    undo,
    redo,
  };
}
export type Session = ReturnType<typeof useEditor>;

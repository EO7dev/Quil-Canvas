import { ids } from "../engine/rules.mjs";
import { useEffect, useState, useRef } from "react";
import { read } from "../engine/stylesheet.mjs";
import { gesture } from "../engine/gesture.mjs";
import { persistent, project, type Request } from "../storage/project";

export function useEditor(initial: string) {
  const [saved, setSaved] = useState(initial),
    [draft, setDraft] = useState(initial);
  const [index, select] = useState(0),
    [live, setLive] = useState(false);
  const [error, fail] = useState(""),
    [busy, setBusy] = useState(persistent);
  const [undo, back] = useState<string[]>([]),
    [redo, forward] = useState<string[]>([]);
  const [retry, pending] = useState<"edit" | "undo" | "redo" | null>(null);
  const [unverified, setUnverified] = useState(""),
    [uncertain, block] = useState(false);
  const active = useRef<{
    gesture: ReturnType<typeof gesture>;
    command: string;
    sequence: number;
  } | null>(null);
  const last = useRef(initial),
    lock = useRef(false),
    prior = useRef<Request | null>(null);
  const id = ids[index],
    props = read(draft, id),
    width = parseInt(props.width),
    radius = parseInt(props["border-radius"]),
    align = props["justify-self"];
  const disabled = busy || !!error,
    dirty = saved !== draft;
  useEffect(() => {
    if (!persistent) return;
    project
      .history()
      .then((h) => {
        back(h.undo);
        forward(h.redo);
        if (h.pending) {
          setUnverified(h.pending);
          fail(
            "Recovered a saved change. Verify the preview before continuing.",
          );
        }
      })
      .catch((e) => {
        block(true);
        fail(String(e));
      })
      .finally(() => setBusy(false));
  }, []);
  function patch(property: string, value: string) {
    if (lock.current || disabled) return;
    if (!active.current) {
      const command = crypto.randomUUID();
      active.current = {
        gesture: gesture(saved, id, property, command),
        sequence: 0,
        command,
      };
    }
    const g = active.current;
    last.current = g.gesture.update({
      command: g.command,
      sequence: ++g.sequence,
      value,
    });
    setDraft(last.current);
  }
  function restore() {
    if (lock.current || uncertain || unverified) return;
    active.current?.gesture.cancel();
    active.current = null;
    last.current = saved;
    prior.current = null;
    setDraft(saved);
    fail("");
    pending(null);
  }
  async function recheck() {
    if (lock.current || !unverified) return;
    lock.current = true;
    setBusy(true);
    try {
      const result = await project.verifyAgain(unverified);
      if (result.state !== "verified")
        throw Error(result.error || "Verification failed.");
      setUnverified("");
      fail("");
    } catch (e) {
      fail(String(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function save(
    next = last.current,
    mode: "edit" | "undo" | "redo" = "edit",
  ) {
    if (lock.current || uncertain || unverified || !next) return;
    if (next === saved) {
      restore();
      return;
    }
    const g = active.current;
    const request: Request =
      prior.current ??
      (g
        ? g.gesture.finish(g.sequence)
        : {
            command: crypto.randomUUID(),
            sequence: 1,
            intent: mode === "edit" ? "reset" : mode,
            base: saved,
            id,
            property: "width",
            value: read(next, id).width,
            scope: "instance",
          });
    active.current = null;
    lock.current = true;
    setBusy(true);
    last.current = next;
    setDraft(next);
    try {
      if (persistent) {
        prior.current = request;
        // Give React's layout effect a frame to install the proposed CSS before measurement.
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        const result = await project.execute(request);
        if (result.state === "rejected") {
          prior.current = { ...request, command: crypto.randomUUID() };
          throw Error(result.error || "Rejected before saving.");
        }
        prior.current = null;
        if (result.state === "uncertain") {
          block(true);
          throw Error(
            "Save outcome uncertain. Reopen to reconcile before editing.",
          );
        }
        if (result.state === "unchanged")
          throw Error("No source change was confirmed.");
        if (result.state === "saved-unverified") {
          setUnverified(result.receipt.transaction);
          fail(result.error || "Verification needed.");
        } else fail("");
      } else fail("");
      back(mode === "undo" ? undo.slice(0, -1) : [...undo, saved]);
      forward(
        mode === "undo"
          ? [...redo, saved]
          : mode === "redo"
            ? redo.slice(0, -1)
            : [],
      );
      setSaved(next);
      pending(null);
    } catch (e) {
      fail(String(e));
      pending(mode);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const status = uncertain
    ? "Recovery required"
    : unverified
      ? "Saved, unverified"
      : error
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
    uncertain,
    unverified,
    recheck,
  };
}
export type Session = ReturnType<typeof useEditor>;

import {CodeTab,type CodeHost} from "./CodeWorkspace";
import { motion, useReducedMotion } from "framer-motion";
import { useState, useEffect, useRef, type ReactNode } from "react";
import {
  ChevronDown,
  Play,
  PenTool,
  Settings2,
  Sparkles, Palette,
  Undo2,
  Redo2,
  MousePointer2,
  Hand,
  Pointer,
  Copy,
  X,
} from "lucide-react";
export function Mark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 32 32" fill="none">
      <circle cx="15" cy="15" r="10.5" stroke="currentColor" strokeWidth="6" />
      <path d="M14 17h8l10 13h-8z" fill="var(--q-ultraviolet)" />
    </svg>
  );
}
export type Tool = "Select" | "Interact" | "Pan";
export function Icon({
  name,
  children,
  action,
  active,
  disabled,
}: {
  name: string;
  children: ReactNode;
  action: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <motion.button
      whileTap={{ scale: 0.96 }}
      type="button"
      aria-label={name}
      title={name}
      aria-pressed={active}
      disabled={disabled}
      onClick={action}
    >
      {children}
    </motion.button>
  );
}
export function Top({
  code,
  name,
  preview,
  change,
  status,
  settings,
  projects,
  agent, globals,
  connected = false,
  offline = false,
  locked = false,
  profile,
}: {
  name: string;
  code?: CodeHost;
  preview: boolean;
  change: (b: boolean) => void;
  status: ReactNode;
  settings: () => void;
  projects: () => void;
  agent: () => void;
  globals?:()=>void;
  connected?: boolean;
  offline?: boolean;
  locked?: boolean;
  profile?: () => void;
}) {
  return (
    <div className="qtop">
      <div className="qgroup">
        <button className="qbrand" onClick={projects} aria-label="Quil menu">
          <Mark />
          Quil
        </button>
        <span className="qdivider" />
        <button className="qtitle" onClick={projects}>
          <span>{name}</span>
          <ChevronDown size={14} />
        </button>
        <span className="qsave" role="status">
          {status}
        </span>
      </div>
      <div className="qmodes">
        {["Design", "Preview"].map((v, i) => (
          <button
            key={v}
            aria-pressed={preview === !!i}
            disabled={locked}
            aria-label={
              connected
                ? preview
                  ? i
                    ? "Preview"
                    : "Artboards"
                  : i
                    ? "Back to preview"
                    : "Design"
                : v
            }
            onClick={() => change(!!i)}
          >
            {i ? <Play /> : <PenTool />}
            {v}
          </button>
        ))}
        {code?.api.code && <CodeTab key={code.session} host={code} locked={locked} preview={preview} change={change}/>}
      </div>
      <div className="qgroup qend">
        <span className="qconnection" data-offline={offline}>
          <span />
          {offline ? "Unavailable" : connected ? "Connected" : "Demo"}
        </span>
        {globals&&<button aria-label="Globals" title="Globals" disabled={locked} onClick={globals}><Palette/><span className="qglobalname">Globals</span></button>}
        <button className="qagent" onClick={agent}>
          <Sparkles />
          Agent
        </button>
        <Icon name="Settings" action={settings}>
          <Settings2 />
        </Icon>
        <button
          className="qavatar"
          aria-label="Workspace menu"
          onClick={profile || projects}
        >
          {connected ? name.slice(0, 2).toUpperCase() : "EO"}
        </button>
      </div>
    </div>
  );
}
export function Tools({
  tool,
  choose,
  undo,
  redo,
  locked,
  history = true,
  children,
}: {
  tool: Tool;
  choose: (t: Tool) => void;
  undo?: () => void;
  redo?: () => void;
  history?: boolean;
  locked?: boolean;
  children?: ReactNode;
}) {
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="qtools"
      role="group"
      aria-label="Canvas tools"
    >
      {(
        [
          ["Select", MousePointer2, "V"],
          ["Interact", Pointer, "I"],
          ["Pan", Hand, "H"],
        ] as const
      ).map(([name, G, k]) => (
        <Icon
          key={name}
          name={name + " (" + k + ")"}
          disabled={locked}
          active={tool === name}
          action={() => choose(name)}
        >
          <G fill={name === "Select" ? "currentColor" : "none"} />
        </Icon>
      ))}
      {history && (
        <>
          <span className="qdivider" />
          <Icon name="Undo" disabled={!undo || locked} action={() => undo?.()}>
            <Undo2 />
          </Icon>
          <Icon name="Redo" disabled={!redo || locked} action={() => redo?.()}>
            <Redo2 />
          </Icon>
        </>
      )}
      {children}
    </motion.div>
  );
}
export function Sheet({
  title,
  close,
  children,
  drawer = false,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  drawer?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      className={"qsheet " + (drawer ? "qdrawer" : "")}
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <motion.div
        initial={reduced ? false : { opacity: 0, y: drawer ? 14 : 5 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div className="qbetween">
          <strong>{title}</strong>
          <Icon name="Close" action={close}>
            <X />
          </Icon>
        </div>
        {children}
      </motion.div>
    </dialog>
  );
}
export function Brief({
  context,
  close,
  children,
}: {
  context: string;
  close: () => void;
  children?: ReactNode;
}) {
  const [prompt, set] = useState(() => {
      try {
        return sessionStorage.getItem("quil.brief." + context) ?? "";
      } catch {
        return "";
      }
    }),
    [note, say] = useState("");
  useEffect(() => {
    try {
      if (prompt) sessionStorage.setItem("quil.brief." + context, prompt);
      else sessionStorage.removeItem("quil.brief." + context);
    } catch {}
  }, [prompt, context]);
  const result =
    context +
    "\n" +
    prompt +
    "\nPreserve other routes, states and overrides. Show the proposed changes for review before writing.";
  return (
    <Sheet title="Agent workspace" drawer close={close}>
      <div className="qmuted">{context}</div>
      <textarea
        aria-label="Agent request"
        value={prompt}
        onChange={(e) => {
          set(e.target.value);
          say("");
        }}
        placeholder="Describe a change for your coding agent…"
      />
      {children}
      <div className="qbetween">
        <small role="status">
          {note ||
            "Copy a scoped request to your agent. Nothing is sent automatically."}
        </small>
        <button
          className="qprimary"
          disabled={!prompt.trim()}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(result);
              say("Request copied");
            } catch {
              say("Select and copy the request below");
            }
          }}
        >
          <Copy /> Copy request
        </button>
      </div>
      {note.startsWith("Select") && (
        <textarea readOnly value={result} onFocus={(e) => e.target.select()} />
      )}
    </Sheet>
  );
}
export function Section({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  return (
    <details open className="qsection">
      <summary>
        {name}
        <ChevronDown />
      </summary>
      {children}
    </details>
  );
}

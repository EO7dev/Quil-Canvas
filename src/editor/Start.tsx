import { useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  Laptop,
  LoaderCircle,
  Monitor,
  MousePointer2,
  PenTool,
  Plug,
  ShieldCheck,
  Terminal,
  Unplug,
} from "lucide-react";
import { ProjectPicker } from "./ProjectPicker";
import { Mark, Sheet } from "./Workspace";

export type Phase = "local" | "waiting" | "paired" | "failed";

function Setup() {
  const [cmd, setCmd] = useState("npm run studio -- /path/to/your/project");
  const [message, say] = useState("");
  return (
    <>
      <p>
        Use Node 24.11 or later in the 24.x series. From the Quil source
        directory, run <code>npm ci --ignore-scripts</code> once.
      </p>
      <label>
        Open
        <select
          value={cmd}
          onChange={(e) => {
            setCmd(e.target.value);
            say("");
          }}
        >
          <option value="npm run studio -- /path/to/your/project">
            My React app
          </option>
          <option value="npm run practice">Practice project</option>
        </select>
      </label>
      <div className="start-command">
        <code>{cmd}</code>
        <button
          aria-label="Copy command"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(cmd);
              say("Command copied");
            } catch {
              say("Select and copy the command.");
            }
          }}
        >
          {message === "Command copied" ? <Check /> : <Copy />}
        </button>
      </div>
      {message && <small role="status">{message}</small>}
      <p>
        {cmd.includes("studio")
          ? "Replace the path with your app folder. "
          : ""}
        Open the private link printed in your terminal. Keep it private and
        leave the terminal open.
      </p>
      <small>
        Open project → Inspect → Review dev → Approve and start. Only approve
        scripts from projects you trust.
      </small>
    </>
  );
}

function Illustration() {
  const reduced = useReducedMotion();
  return (
    <div className="start-art" aria-hidden>
      <motion.div
        className="start-frame"
        initial={reduced ? false : { y: 12, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.28 }}
      >
        <span>
          <Monitor /> Desktop
        </span>
        <div className="start-line">
          <b />
          <b />
          <b />
        </div>
        <div className="start-sketch">
          <div />
          <div />
          <div />
          <div />
        </div>
        <div className="start-wave">
          {Array.from({ length: 29 }, (_, i) => (
            <span
              key={i}
              style={{ transform: "rotate(" + (-27 + i * 2) + "deg)" }}
            />
          ))}
        </div>
        <div className="start-pick">
          <b />
          <b />
          <b />
          <b />
        </div>
      </motion.div>
      <motion.div
        className="start-pointer"
        initial={reduced ? false : { x: 24, y: 20, opacity: 0 }}
        animate={{ opacity: 1, x: 0, y: 0 }}
        transition={{ duration: 0.35, delay: 0.14 }}
      >
        <MousePointer2 />
        <span>
          <PenTool />
          Design
        </span>
      </motion.div>
    </div>
  );
}
export function Start({ phase }: { phase: Phase }) {
  const [help, toggle] = useState(false);
  const paired = phase === "paired",
    busy = phase === "waiting";
  return (
    <div className="start">
      <header>
        <strong>
          <Mark />
          Quil
        </strong>
        <span>Local workspace</span>
        <button onClick={() => toggle(true)}>
          Setup guide <ChevronDown />
        </button>
      </header>
      <div className="start-body">
        <section>
          <div className="start-status" data-phase={phase}>
            {paired ? (
              <Plug />
            ) : busy ? (
              <LoaderCircle className="spin" />
            ) : phase === "failed" ? (
              <Unplug />
            ) : (
              <Laptop />
            )}
            {paired
              ? "Project access granted"
              : busy
                ? "Pairing with Quil Connect…"
                : phase === "failed"
                  ? "Connection unavailable"
                  : "Quil Connect"}
          </div>
          <h1>
            {paired
              ? "Open your app"
              : busy
                ? "Connecting…"
                : phase === "failed"
                  ? "Open a fresh link"
                  : "Connect your app"}
          </h1>
          <p role={phase === "failed" ? "alert" : "status"}>
            {paired
              ? "Choose the app to open. You’ll review its development script before starting the live preview."
              : busy
                ? "Checking the private link and local project access."
                : phase === "failed"
                  ? "The link may have expired or already been used. Restart Quil Connect and allow local network access for this studio."
                  : "Launch Quil from a trusted React project to edit its running interface and save changes directly to source."}
          </p>
          {paired ? (
            <ProjectPicker />
          ) : (
            <button
              className="start-cta"
              disabled={busy}
              onClick={() => toggle(true)}
            >
              <Terminal />
              Setup instructions
              <ArrowRight />
            </button>
          )}
          {!busy && (
            <a href="?demo" target="_blank" rel="noreferrer">
              Try the browser demo <ArrowRight />
            </a>
          )}
        </section>
        <Illustration />
      </div>
      <footer>
        <ShieldCheck /> Project files stay on this computer. Review changes
        before sharing with an agent.
      </footer>
      {help && (
        <Sheet title="Start Quil Connect" close={() => toggle(false)}>
          <Setup />
        </Sheet>
      )}
    </div>
  );
}

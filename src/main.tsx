import { createRoot } from "react-dom/client";
import { MotionConfig } from "framer-motion";
import { Start, type Phase } from "./editor/Start";
import { Demo } from "./editor/Demo";
import { connectLocal } from "./storage/local";
import { ids } from "./engine/rules.mjs";
import { read } from "./engine/stylesheet.mjs";
import { project } from "./storage/project";
import { Editor } from "./editor/Editor";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "@fontsource/inter/latin-700.css";
import "./studio.css";
import "./editor/workspace.css";
import "./editor/orbit.css";
import "./editor/connected.css";

const root = createRoot(document.getElementById("app")!);
function render(page: React.ReactNode) {
  root.render(
    <MotionConfig
      reducedMotion="user"
      transition={{ duration: 0.16, ease: "easeOut" }}
    >
      {page}
    </MotionConfig>,
  );
}
function home(phase: Phase) {
  render(<Start phase={phase} />);
}
function retryPairing() {
  if (location.hash.startsWith("#quil=")) void start();
}
async function start() {
  window.removeEventListener("hashchange", retryPairing);
  if (!window.quilProjects && location.hash.startsWith("#quil=")) {
    home("waiting");
    try {
      const paired = await connectLocal();
      if (!paired) throw Error();
      window.quilProjects = paired;
    } catch {
      window.addEventListener("hashchange", retryPairing);
      home("failed");
      return;
    }
  }
  // Always give an already paired session precedence over a sample URL.
  if (window.quilProjects && !window.quil) {
    home("paired");
    return;
  }
  if (!window.quil && location.search !== "?cards") {
    if (location.search === "?demo") {
      render(<Demo />);
      return;
    }
    window.addEventListener("hashchange", retryPairing);
    home("local");
    return;
  }
  try {
    const css = await project.load();
    read(css, ids[0]);
    render(<Editor initial={css} />);
  } catch (e) {
    render(<div role="alert">Cannot open cards.css. {String(e)}</div>);
  }
}
void start();

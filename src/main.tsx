import { ids } from "./engine/rules.mjs";
import { createRoot } from "react-dom/client";
import { connectLocal } from "./storage/local";
import { project } from "./storage/project";
import { read } from "./engine/stylesheet.mjs";
import { Editor } from "./editor/Editor";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "./studio.css";
const root = createRoot(document.getElementById("app")!);
// A second launch link to the same studio can be a fragment-only navigation.
// Allow retry on the failure screen without reloading an active editing session.
function retryPairing() {
  if (location.hash.startsWith("#quil=")) {
    window.removeEventListener("hashchange", retryPairing);
    void start();
  }
}
async function start() {
  try {
    if (!window.quilProjects && location.hash.startsWith("#quil=")) {
      try {
        window.quilProjects = await connectLocal();
      } catch {
        window.addEventListener("hashchange", retryPairing);
        root.render(
          <div role="alert">
            Could not pair with Quil. Allow local network access for your
            trusted studio and reopen the link. If it expired, restart the
            runtime. <a href="/">Open session-only demo</a>
          </div>,
        );
        return;
      }
    }
    const css = await project.load();
    read(css, ids[0]);
    root.render(<Editor initial={css} />);
  } catch (e) {
    root.render(<div role="alert">Cannot open cards.css. {String(e)}</div>);
  }
}
void start();

import { ids } from "./engine/rules.mjs";
import { createRoot } from "react-dom/client";
import { project } from "./storage/project";
import { read } from "./engine/stylesheet.mjs";
import { Editor } from "./editor/Editor";
import "@fontsource/inter/latin-500.css";
import "@fontsource/inter/latin-600.css";
import "./studio.css";
const root = createRoot(document.getElementById("app")!);
async function start() {
  try {
    const css = await project.load();
    read(css, ids[0]);
    root.render(<Editor initial={css} />);
  } catch (e) {
    root.render(<div role="alert">Cannot open cards.css. {String(e)}</div>);
  }
}
void start();

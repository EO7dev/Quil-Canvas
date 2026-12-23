import { readFileSync } from "node:fs";
// Drivers supply browser code from the trusted Quil package only.
const core =
  readFileSync(new URL("../dist/live-probe.js", import.meta.url), "utf8") +
  "\n" +
  [
    "style-guest",
    "mapping-guest",
    "identity",
    "geometry",
    "layout-guest",
    "playback",
    "inspection",
    "draft-guest",
    "guest",
  ]
    .map((name) =>
      readFileSync(new URL("./" + name + ".js", import.meta.url), "utf8"),
    )
    .join("\n");
export function previewModule(settings, driver) {
  return (
    "const settings=" + JSON.stringify(settings) + ";\n" + driver + "\n" + core
  );
}

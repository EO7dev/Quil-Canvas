import { build } from "esbuild";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
const bundle = async (entry, define = {}) => {
  const { outputFiles } = await build({
    entryPoints: [entry],
    define,
    bundle: true,
    write: false,
    outdir: "dist",
    minify: true,
    loader: { ".woff2": "dataurl", ".woff": "dataurl" },
  });
  return (ext) => outputFiles.find((f) => f.path.endsWith(ext)).text;
};
const app = await bundle("example/cards.tsx");
const script = (js) =>
  "<script>" + js.replaceAll(/<\/script/gi, "<\\/script") + "</script>";
const frame =
  "<style>" +
  app(".css") +
  '</style><style id="rules"></style><div id="root"></div>' +
  script(app(".js"));
const studio = await bundle("src/main.tsx", {
  FRAME: JSON.stringify(frame),
  SOURCE: JSON.stringify(readFileSync("example/cards.css", "utf8")),
});
// The standalone HTML can be distributed separately from the connector.
const fontNotices = ["next", "mono"]
  .map((face) =>
    readFileSync(
      `node_modules/@fontsource-variable/atkinson-hyperlegible-${face}/LICENSE`,
      "utf8",
    )
      .replaceAll("*/", "* /")
      .replaceAll("<", "&lt;"),
  )
  .join("\n");
mkdirSync("dist", { recursive: true });
writeFileSync(
  "dist/index.html",
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; font-src data:; connect-src http://127.0.0.1:*; frame-src 'self' about: http://127.0.0.1:*"><title>Quil · Design workspace</title><style>/*${fontNotices}*/${studio(".css")}</style><div id="app"></div>${script(studio(".js"))}</html>`,
);
// Node hosts only. Never bundle filesystem access in the studio.
await build({
  entryPoints: ["src/engine/project/registry.ts"],
  platform: "node",
  format: "cjs",
  target: "node24",
  bundle: true,
  outfile: "dist/project.cjs",
});

// Process-local, development-only JSX instrumentation.
await build({
  entryPoints: ["runtime/sites.ts"],
  platform: "node",
  format: "esm",
  packages: "external",
  target: "node24",
  bundle: true,
  outfile: "dist/sites.mjs",
});

await build({
  entryPoints: ["src/engine/inspection/browser.ts"],
  platform: "browser",
  format: "iife",
  globalName: "quilEvidence",
  bundle: true,
  target: "es2022",
  outfile: "dist/live-probe.js",
});

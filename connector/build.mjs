// Build from the repository root after npm run build. No installs in the customer project.
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import {
  mkdir,
  rm,
  writeFile,
  copyFile,
  readFile,
  readdir,
  chmod,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { version } from "./project.mjs";
const studio = process.env.QUIL_STUDIO_ORIGIN ?? "";
if (
  studio &&
  (new URL(studio).origin !== studio || !studio.startsWith("https://"))
)
  throw Error("Expected an HTTPS origin");
if (process.env.QUIL_RELEASE === "1" && !studio)
  throw Error("Release requires a pinned HTTPS studio");
const dest = resolve("dist/connect");
const outdir = join(dest, "runtime");
await rm(dest, { recursive: true, force: true });
await mkdir(outdir, { recursive: true });
await mkdir(join(dest, "dist"));
const entries = [
  "connector/cli",
  "runtime/diff-worker",
  "runtime/globals-worker",
  "runtime/vite-child",
  "runtime/vite-bridge",
  "runtime/next-child",
  "runtime/next-turbo-child",
];
const { metafile } = await build({
  entryPoints: entries.map((e) => e + ".mjs"),
  entryNames: "[name]",
  chunkNames: "engine-[hash]",
  outdir,
  define: { QUIL_STUDIO_ORIGIN: JSON.stringify(studio) },
  bundle: true,
  splitting: true,
  platform: "node",
  target: "node24",
  format: "esm",
  outExtension: { ".js": ".mjs" },
  metafile: true,
  legalComments: "inline",
  banner: {
    js: 'import { createRequire as __quilRequire } from "node:module";const require=__quilRequire(import.meta.url);',
  },
});
await chmod(join(outdir, "cli.mjs"), 0o755);
for (const name of studio ? ["live-probe.js"] : ["index.html", "live-probe.js"])
  await copyFile("dist/" + name, join(dest, "dist", name));
for (const name of [
  "style-guest",
  "mapping-guest",
  "identity",
  "geometry",
  "layout-guest",
  "playback",
    "scenes",
    "transport",
  "inspection",
  "draft-guest",
  "guest",
  "next-guest",
  "vite-guest",
]) {
  await copyFile("runtime/" + name + ".js", join(outdir, name + ".js"));
}
await copyFile("runtime/windows-job.ps1", join(outdir, "windows-job.ps1"));
await copyFile("connector/relay.cjs", join(outdir, "relay.cjs"));
await copyFile("connector/README.md", join(dest, "README.md"));
// Include the licenses of dependencies bundled in the browser, registry and Node entries.
const packages = new Set([
  "react",
  "react-dom",
  "scheduler",
  "lucide-react",
  "framer-motion",
  "motion-utils",
  "motion-dom",
  "@fontsource-variable/atkinson-hyperlegible-next",
  "@fontsource-variable/atkinson-hyperlegible-mono",
  "@babel/parser",
  "postcss",
]);
for (const file of Object.keys(metafile.inputs)) {
  const match = file.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//);
  if (match) packages.add(match[1].slice("node_modules/".length));
}
let notices = "";
for (const name of [...packages].sort()) {
  const dir = join("node_modules", name);
  const license = (await readdir(dir)).find((x) =>
    /^(licen[cs]e|copying|ofl)(-MIT)?(\.\w+)?$/i.test(x),
  );
  if (!license) throw Error("Review missing license: " + name);
  notices +=
    "\n\n" + name + "\n" + (await readFile(join(dir, license), "utf8"));
}
await writeFile(join(dest, "THIRD-PARTY.txt"), notices);
await writeFile(
  join(dest, "package.json"),
  JSON.stringify(
    {
      name: "@quil/connect",
      version,
      ...(!studio ? { private: true } : {}),
      license: "UNLICENSED",
      type: "module",
      engines: { node: ">=24.11.0 <25" },
      bin: { "quil-connect": "runtime/cli.mjs" },
      files: ["runtime", "dist", "THIRD-PARTY.txt"],
    },
    null,
    2,
  ) + "\n",
);
const npm = process.env.npm_execpath;
const args = [
  "pack",
  "--ignore-scripts",
  "--offline",
  "--pack-destination",
  resolve("dist"),
];
execFileSync(npm ? process.execPath : "npm", npm ? [npm, ...args] : args, {
  cwd: dest,
  stdio: "inherit",
});

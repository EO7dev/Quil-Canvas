import { viteLaunch } from "./launch.mjs";
import { bridgeOptions } from "./vite-bridge.mjs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { hash } from "../src/engine/project/disk.ts";
function inspect(lease, script, { fault, trust }) {
  if (!lease.inputsCurrent()) trust();
  const { catalog: c, root, workspaceRoot } = lease;
  if (c.framework !== "react-vite" || c.packageManager === "unknown")
    fault(
      "UNSUPPORTED",
      "Choose a React/Vite application with a known package manager.",
      "Check the package manager or attach a running server.",
    );
  const manifest = readFileSync(join(root, "package.json"));
  if (hash(manifest) !== c.manifest) trust();
  const { scripts } = JSON.parse(manifest.toString().replace(/^\uFEFF/, ""));
  if (
    !c.scripts.includes(script) ||
    !viteLaunch(scripts[script]) ||
    scripts["pre" + script] ||
    scripts["post" + script]
  )
    fault(
      "UNSUPPORTED",
      "Use a Vite script with supported loopback options and no lifecycle hooks.",
      "Ask your agent to start the project with the Quil plugin and attach.",
    );
  const roots = [root, workspaceRoot];
  const installed = (dep) =>
    roots.find((dir) =>
      existsSync(join(dir, "node_modules", dep, "package.json")),
    );
  if (!installed("vite"))
    fault(
      "RUNTIME_MISSING",
      "Vite is missing.",
      "Install project dependencies outside Quil and rescan.",
    );
  if (c.missing.length || !installed("react") || !installed("react-dom"))
    fault(
      "RUNTIME_MISSING",
      "Missing application dependencies.",
      "Install dependencies outside Quil and rescan.",
    );
  if (!existsSync(join(root, "index.html")))
    fault(
      "PROJECT_INVALID",
      "The selected Vite application has no index.html.",
    );
  return scripts[script];
}

// Compare served source to the selected index. Never evaluate a server response.
async function matches(lease, origin, body) {
  try {
    const names = lease.authored
      .filter((n) => /^[\w./-]+\.[jt]sx?$/.test(n))
      .sort(
        (a, b) =>
          Number(/(^|\/)main\./.test(b)) - Number(/(^|\/)main\./.test(a)),
      )
      .slice(0, 2);
    if (!names.length) return false;
    await body(origin + "/");
    const results = await Promise.all(
      names.map(async (name) => {
        const data = await body(origin + "/" + name + "?raw");
        const literal = /^export default ("(?:[^"\\]|\\.)*");?\s*$/.exec(data);
        const text = literal ? JSON.parse(literal[1]) : data;
        await lease.verifyFile(name);
        return text.length > 0 && hash(text) === lease.resolve(name).revision;
      }),
    );
    return results.every(Boolean) && lease.inputsCurrent();
  } catch {
    return false;
  }
}

export const reactVite = {
  inspect,
  matches,
  plan: viteLaunch,
  bridgeOptions,
  child: new URL("./vite-child.mjs", import.meta.url),
  identityPath: "/__quil/identity",
  context(lease, studio, paths) {
    return {
      plugin: fileURLToPath(new URL("./vite-bridge.mjs", import.meta.url)),
      options: {
        ...bridgeOptions(lease, studio),
        files: paths.map((path) => [path, lease.resolve(path).file]),
      },
    };
  },
};

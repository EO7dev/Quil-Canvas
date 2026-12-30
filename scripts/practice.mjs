import { registerOrbit } from "./orbit-states.mjs";
// Run only the bundled practice project. Never install anything into a user's project.
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const folder = fileURLToPath(new URL("../practice/", import.meta.url));
if (
  !existsSync(
    new URL("../practice/node_modules/vite/package.json", import.meta.url),
  )
) {
  console.log("Installing the practice project’s pinned dependencies…");
  execFileSync(
    process.execPath,
    [
      process.env.npm_execpath,
      "ci",
      "--ignore-scripts",
      "--no-fund",
      "--no-audit",
    ],
    { cwd: folder, stdio: "inherit" },
  );
}
console.log("Preparing Orbit and its interactive states…");
await registerOrbit(folder);
const { runConnector } = await import("../dist/connect/runtime/cli.mjs");
const { withAgents, preference } = await import("./agents.mjs");
const args = process.argv.slice(2),
  provider = preference(args);
if (provider && !args.includes("--mcp") && !args.includes("--claude"))
  args.push("--mcp");
await runConnector([folder, ...args], withAgents(folder, undefined, provider));

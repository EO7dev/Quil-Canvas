import { claim, inspect } from "../connector/project.mjs";
import { sessions, install, installMode } from "./sessions.mjs";
import { dependencyRoot } from "./workspace.mjs";
import { withAgents, preference } from "./agents.mjs";
import { visualReview } from "./visual-review.mjs";
import { runConnector } from "../dist/connect/runtime/cli.mjs";
import { realpathSync, existsSync } from "node:fs";

import { nextServices } from "../runtime/next-services.mjs";
async function start([folder, ...args]) {
  const services=nextServices({postgres:process.env.QUIL_NEXT_POSTGRES_URL,network:process.env.QUIL_NEXT_SYSTEM_NETWORK==="1"});
  delete process.env.QUIL_NEXT_POSTGRES_URL;
  delete process.env.QUIL_NEXT_SYSTEM_NETWORK;
  if (!folder || folder.startsWith("-"))
    throw Error("Pass the project folder first.");
  const provider = preference(args);
  if (provider && !args.includes("--mcp") && !args.includes("--claude"))
    args.push("--mcp");
  const flags = args.filter((a) =>
    ["--no-open", "--mcp", "--claude"].includes(a),
  );
  const [action, id, message, ...rest] = args.filter((a) => !flags.includes(a));
  if (rest.length || (message !== undefined && action !== "--checkpoint"))
    throw Error("Unexpected session options");
  if (provider && action === "--direct")
    throw Error("Use a design session with --agent");
  if (action === "--direct" && !id)
    return runConnector([folder, ...flags], Object.assign(visualReview(realpathSync(folder)),{services}));
  if (
    (flags.includes("--mcp") && flags.includes("--claude")) ||
    flags.length !== new Set(flags).size
  )
    throw Error("Choose one agent mode and avoid duplicate flags");
  const manager = sessions(folder);
  if (action === "--list" && !id) return console.log(manager.list().join("\n"));
  if (action === "--checkpoint")
    return console.log(manager.checkpoint(id, message));
  if (action === "--submit") return console.log(manager.submit(id));
  if (action === "--diff") return manager.diff(id);
  if (action === "--remove") {
    const { root } = await inspect(manager.read(id).root);
    const lock = await claim(root);
    try {
      return manager.remove(id);
    } finally {
      await lock.release();
    }
  }
  if (action && action !== "--resume") throw Error("Unknown session option");
  console.error(action ? "Reopening the design session…" : "Preparing a separate design session…");
  const session = action ? manager.read(id) : manager.create();
  const check = () => manager.read(session.id);
  const tree = dependencyRoot(session.root, session.tree);
  const mode = installMode(tree);
  let setup = mode && !existsSync(tree + "/node_modules");
  if (!action && mode === "ci" && setup) {
    try {
      await install(tree, mode);
      setup = false;
    } catch (error) {
      console.error(error.message);
    }
  }
  const review = withAgents(session.root, session, provider, check, services.database);
  review.services=services;
  if (setup)
    review.setup = {
      mode,
      run: async () => {
        check();
        await install(tree, mode);
        check();
      },
    };
  console.error(session.name + " · " + session.root);
  await runConnector([session.root, ...flags], review);
}
start(process.argv.slice(2)).catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});

import { claim, inspect } from "../connector/project.mjs";
import { sessions, install } from "./sessions.mjs";
import { withAgents, preference } from "./agents.mjs";
import { visualReview } from "./visual-review.mjs";
import { runConnector } from "../dist/connect/runtime/cli.mjs";
import { realpathSync } from "node:fs";

async function start([folder, ...args]) {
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
    return runConnector([folder, ...flags], visualReview(realpathSync(folder)));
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
  const session = action ? manager.read(id) : manager.create();
  if (!action) install(session.tree);
  console.error(session.name + " · " + session.root);
  await runConnector(
    [session.root, ...flags],
    withAgents(session.root, session, provider, () => manager.read(session.id)),
  );
}
start(process.argv.slice(2)).catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});

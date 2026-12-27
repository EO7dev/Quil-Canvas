import { agentTools } from "./agent-tools.mjs";
import { startLocal } from "./local.mjs";

const [folder, flag, ...rest] = process.argv.slice(2);
if (
  !folder ||
  rest.length ||
  (flag !== undefined && flag !== "--cooperative" && flag !== "--hybrid")
)
  throw Error("Expected <folder> [--cooperative|--hybrid]");
const host = await startLocal(folder, {
  hybrid: flag === "--hybrid",
  writes: flag === "--cooperative",
});
const { server, transport } = agentTools(host, flag);
let ending = false;
async function stop() {
  if (ending) return;
  ending = true;
  await server.close();
  const result = await host.stop();
  if (!result.ok) process.exitCode = 1;
}
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, stop);
process.stdin.once("end", stop);
server.server.onclose = stop;
console.error("Open privately and select an application: " + host.url);
await server.connect(transport);

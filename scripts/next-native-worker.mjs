import { createRequire } from "node:module";
import { createServer } from "node:http";
import { join } from "node:path";
import { once } from "node:events";
process.once("disconnect", () => process.exit(0));
const dir = process.cwd(),
  next = createRequire(join(dir, "package.json"))("next");
const hostname = "127.0.0.1";
const server = createServer(async (req, res) => {
  try {
    await app.getRequestHandler()(req, res);
  } catch {
    if (!res.headersSent) res.writeHead(500);
    res.end("Native application failed.");
  }
});
server.listen(0, hostname);
await once(server, "listening");
const { port } = server.address();
const app = next({
  dir,
  hostname,
  port,
  dev: true,
  httpServer: server,
  [process.argv[2]]: true,
});
await app.prepare();
process.send(port);

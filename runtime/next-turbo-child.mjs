// Native compiler worker. No private Next APIs. Each generation starts a
// new process in its isolated mirror and is retired before replacing bytes.
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { join } from "node:path";
const dir = process.cwd();
let server, app;
let closing = false;
function exit() {
  if (closing) return;
  closing = true;
  server?.close();
  process.exit(0);
}
process.once("disconnect", exit);
process.once("SIGTERM", exit);
try {
  const next = createRequire(join(dir, "package.json"))("next");
  server = createServer(async (req, res) => {
    try { await app.getRequestHandler()(req, res); }
    catch {
      if (!res.headersSent) res.writeHead(503, {"Cache-Control":"no-store"});
      res.end("Next preview unavailable: NEXT_BUILD_FAILED");
    }
  });
  await new Promise((resolve, reject) =>
    server.once("error", reject).listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  app = next({ dir, dev:true, turbopack:true, hostname:"127.0.0.1",
    port, quiet:true, httpServer:server });
  await app.prepare();
  process.send({port});
} catch {
  process.send?.({error:"NEXT_BUILD_FAILED"}, exit);
}

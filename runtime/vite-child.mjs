import { readFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { hash } from "../src/engine/project/disk.ts";
import { mark } from "../dist/sites.mjs";

let server;
async function exit() {
  const timer = setTimeout(() => process.exit(1), 800);
  try {
    await server?.close();
  } finally {
    clearTimeout(timer);
    process.exit(0);
  }
}
process.once("disconnect", exit);
process.once("SIGTERM", exit);
process.once(
  "message",
  async ({
    studio,
    session,
    project,
    port,
    manifest,
    workspaceRoot,
    files,
  }) => {
    try {
      const root = process.cwd();
      if (hash(readFileSync(join(root, "package.json"))) !== manifest)
        throw Error();
      const base = [root, workspaceRoot].find((r) =>
        existsSync(join(r, "node_modules/vite/package.json")),
      );
      const entry = createRequire(join(base, "package.json")).resolve("vite");
      const { createServer } = await import(pathToFileURL(entry).href);
      const path = "/__quil_" + session + ".js";
      const styles = Object.fromEntries(
        files.map(([name, id]) => [join(root, name).replaceAll("\\", "/"), id]),
      );
      const bridge =
        "const settings=" +
        JSON.stringify({ studio, session, project, styles }) +
        ";\n" +
        readFileSync(new URL("./guest.js", import.meta.url), "utf8");
      const plugin = {
        name: "quil-preview",
        enforce: "pre",
        apply: "serve",
        configResolved(config) {
          if (
            config.root !== root.replaceAll("\\", "/") ||
            config.base !== "/" ||
            config.server.host !== "127.0.0.1" ||
            config.server.https ||
            config.server.middlewareMode
          )
            throw Error();
        },
        configureServer(s) {
          s.middlewares.use((req, res, next) => {
            if (req.url !== path) return next();
            res.writeHead(200, {
              "Content-Type": "text/javascript",
              "Cache-Control": "no-store",
            });
            res.end(bridge);
          });
        },
        transformIndexHtml() {
          return [
            {
              tag: "script",
              attrs: { type: "module", src: path },
              injectTo: "head-prepend",
            },
          ];
        },
        transform(code, id, options) {
          return mark(this, root, id, code, options);
        },
      };
      server = await createServer({
        root,
        logLevel: "silent",
        clearScreen: false,
        plugins: [plugin],
        server: {
          host: "127.0.0.1",
          port,
          strictPort: true,
          open: false,
          https: false,
          proxy: undefined,
        },
      });
      await server.listen();
      const address = server.httpServer?.address();
      if (!address || address.address !== "127.0.0.1") throw Error();
      process.send({ ready: "http://127.0.0.1:" + address.port });
    } catch (error) {
      process.send?.(
        {
          error: /already in use|EADDRINUSE/i.test(error.message)
            ? "PORT_BUSY"
            : "PREVIEW_FAILED",
        },
        exit,
      );
    }
  },
);

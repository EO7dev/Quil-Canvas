import { readFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { randomInt } from "node:crypto";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { hash } from "../src/engine/project/disk.ts";
import { quilVite } from "./vite-bridge.mjs";

import { tmpdir } from "node:os";

let server, cacheDir;
process.once("exit", () => {
  if (cacheDir) {
    try { rmSync(cacheDir, { recursive: true, force: true }); } catch {}
  }
});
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
    mode,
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
      const plugin = quilVite({ studio, session, project, root, files });
      // Staged projects may share the same node_modules symlink. Never let
      // one optimizer rename or invalidate another server's dependency graph.
      cacheDir = mkdtempSync(join(tmpdir(), "quil-vite-"));
      server = await createServer({
        cacheDir,
        root,
        mode,
        logLevel: "silent",
        clearScreen: false,
        plugins: [plugin],
        server: {
          host: "127.0.0.1",
          // Vite 7 treats zero as its default (usually 5173). Start at
          // a high port and allow fallback only for automatic launches.
          port: port || randomInt(20000, 49000),
          strictPort: Boolean(port),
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

import { readFileSync, existsSync, mkdtempSync, rmSync, lstatSync, realpathSync } from "node:fs";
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
        // Diagnostic source maps preserve the user's actual compiler/config;
        // imported rules without exact mappings remain read-only.
        css: { devSourcemap: true },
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
      const authored=new Set(files.map(([path])=>path));
      process.on("message",message=>{
        if(message?.type!=="quil-source-sync"||message.session!==session||typeof message.request!=="string")return;
        let ok=false;
        try{
          if(!Array.isArray(message.files)||!message.files.length||message.files.length>32)throw Error("Invalid synchronization");
          const verified=message.files.map(({path,revision})=>{
            if(!authored.has(path)||!/^[a-f0-9]{64}$/.test(revision))throw Error("Unrecognized source");
            const file=join(root,path),st=lstatSync(file);
            if(!st.isFile()||st.nlink!==1||st.size>4194304||realpathSync(file)!==file||hash(readFileSync(file))!==revision)throw Error("Source changed");
            return file;
          });
          for(const file of verified)server.watcher.emit("change",file.replaceAll("\\","/"));
          ok=true;
        }catch{/* Report failure; never replay a saved mutation. */}
        process.send?.({sourceSync:message.request,ok});
      });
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

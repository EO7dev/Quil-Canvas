// Run the installed framework in a disposable development tree. Both server
// and client compile the same marked JSX. Never change the real Next config.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  existsSync,
  symlinkSync,
  realpathSync,
  lstatSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { hash, safe } from "../src/engine/project/disk.ts";
import { mark } from "../dist/sites.mjs";
import { previewModule } from "./preview-module.mjs";
const root = process.cwd();
let dir,
  timer,
  app,
  server,
  closing = false;
function exit() {
  if (closing) return;
  closing = true;
  clearInterval(timer);
  server?.close();
  try {
    if (dir) rmSync(dir, { recursive: true, force: true });
  } finally {
    process.exit(0);
  }
}
process.once("disconnect", exit);
process.once("SIGTERM", exit);
process.once(
  "message",
  async ({
    session,
    studio,
    project,
    files,
    workspaceRoot,
    manifest,
    port,
  }) => {
    try {
      process.env.NEXT_TELEMETRY_DISABLED = "1";
      const pkg = readFileSync(join(root, "package.json"));
      if (hash(pkg) !== manifest) throw Error();
      dir = mkdtempSync(join(tmpdir(), "quil-next-"));
      const base = [root, workspaceRoot].find((r) =>
        existsSync(join(r, "node_modules/next/package.json")),
      );
      symlinkSync(
        join(base, "node_modules"),
        join(dir, "node_modules"),
        "junction",
      );
      writeFileSync(join(dir, "package.json"), pkg);
      const versions = new Map(),
        registry = new Map();
      const driver = readFileSync(
        new URL("./next-guest.js", import.meta.url),
        "utf8",
      );
      const entry = join(
        dir,
        existsSync(join(root, "src")) &&
          !existsSync(join(root, "pages")) &&
          !existsSync(join(root, "app"))
          ? "src"
          : "",
        "instrumentation-client.js",
      );
      let busy = false;
      async function refresh() {
        if (busy) return;
        busy = true;
        try {
          let changed = false;
          for (const [name, file] of files) {
            if (!safe(name)) throw Error();
            const path = join(root, name),
              output = join(dir, name);
            const stat = lstatSync(path);
            if (
              !stat.isFile() ||
              stat.nlink !== 1 ||
              stat.size > 4194304 ||
              realpathSync(path) !== path
            )
              throw Error();
            const key = [stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join(
              ":",
            );
            if (versions.get(name) === key) continue;
            const text = readFileSync(path, "utf8");
            const marked = await mark(
              { environment: { name: "client" } },
              root,
              path,
              text,
              { ssr: false },
            );
            const code = marked?.code ?? text;
            const sites = [
              ...code.matchAll(/data-quil-site="([a-f0-9-]{36})"/g),
            ].map((m) => m[1]);
            if (sites.length)
              registry.set(file, {
                sites,
                revision: hash(text),
                output: hash(code),
              });
            else registry.delete(file);
            mkdirSync(dirname(output), { recursive: true });
            writeFileSync(output, code);
            versions.set(name, key);
            changed = true;
          }
          if (changed) {
            mkdirSync(dirname(entry), { recursive: true });
            writeFileSync(
              entry,
              previewModule(
                { studio, project, session, records: [...registry] },
                driver,
              ),
            );
          }
        } finally {
          busy = false;
        }
      }
      await refresh();
      const next = createRequire(join(dir, "package.json"))("next");
      server = createServer((req, res) =>
        app
          .getRequestHandler()(req, res)
          .catch(() => {
            res.writeHead(500);
            res.end();
          }),
      );
      await new Promise((resolve, reject) =>
        server.once("error", reject).listen(port, "127.0.0.1", resolve),
      );
      const bound = server.address().port;
      app = next({
        dir,
        dev: true,
        webpack: true,
        hostname: "127.0.0.1",
        port: bound,
        quiet: true,
      });
      await app.prepare();
      timer = setInterval(() => refresh().catch(exit), 700);
      process.send({ ready: "http://127.0.0.1:" + bound });
    } catch (e) {
      process.send?.(
        { error: e.code === "EADDRINUSE" ? "PORT_BUSY" : "PREVIEW_FAILED" },
        exit,
      );
    }
  },
);

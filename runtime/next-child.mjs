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
import { markNextCss } from "./next-css.mjs";
import { nextBuildBarrier } from "./next-build.mjs";
import { randomUUID } from "node:crypto";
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
      const barrier = nextBuildBarrier();
      const key = "quil-next-build-" + randomUUID();
      globalThis[Symbol.for(key)] = barrier.plugin;
      writeFileSync(join(dir, "next.config.mjs"),
        "export default {webpack(config){const plugin=globalThis[Symbol.for(" + JSON.stringify(key) +
        ")];if(!plugin)throw Error('Quil compiler barrier unavailable');config.plugins.push(plugin);return config;}};");
      let refreshing;
      function refresh() {
        if (!refreshing) refreshing = copy().finally(() => { refreshing = undefined; });
        return refreshing;
      }
      async function copy() {
          const changes = [];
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
            const css = name.endsWith(".module.css") ? markNextCss(text) : null;
            const code = css?.code ?? marked?.code ?? text;
            const sites = [
              ...code.matchAll(/data-quil-site="([a-f0-9-]{36})"/g),
            ].map((m) => m[1]);
            if (css) registry.set(file, { css: true, moduleCss: true, nextCss: css.entries, revision: hash(text), output: hash(code) });
            else if (sites.length)
              registry.set(file, {
                sites,
                revision: hash(text),
                output: hash(code),
              });
            else registry.delete(file);
            changes.push({ name, output, code, key });
          }
          if (changes.length) {
            // Stage all instrumentation before mutating the mirror. Writes
            // and generation publication run in one event-loop turn.
            for (const {name, output, code, key} of changes) {
              mkdirSync(dirname(output), { recursive: true });
              writeFileSync(output, code);
              versions.set(name, key);
            }
            mkdirSync(dirname(entry), { recursive: true });
            writeFileSync(entry, previewModule(
              { studio, project, session, records: [...registry] }, driver));
            barrier.changed([...changes.map(c => c.output), entry]);
          }
      }
      await refresh();
      const next = createRequire(join(dir, "package.json"))("next");
      server = createServer(async (req, res) => {
        try {
          // Fresh navigations and RSC requests cannot bypass a pending
          // authored revision simply because the periodic poll has not run.
          if (!req.url?.startsWith("/_next/")) {
            await refresh();
            await barrier.ready();
          }
          await app.getRequestHandler()(req, res);
        } catch (error) {
          if (!res.headersSent) res.writeHead(503, {"Cache-Control":"no-store"});
          res.end("Next preview unavailable: " + (["NEXT_BUILD_TIMEOUT","NEXT_BUILD_FAILED"].includes(error.message) ? error.message : "PREVIEW_FAILED"));
        }
      });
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
        httpServer: server,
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

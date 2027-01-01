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
} from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { hash, safe } from "../src/engine/project/disk.ts";
import { mark } from "../dist/sites.mjs";
import { previewModule } from "./preview-module.mjs";
import { markNextCss, markNextGlobals } from "./next-css.mjs";
import { nextAssets } from "./next-assets.mjs";
import { nextSource } from "./next-source.mjs";
import { nextBuildBarrier } from "./next-build.mjs";
import { mirrorTurboDependencies, nextTurboServer } from "./next-turbo.mjs";
import { assertNextConfiguration, materializeNextConfiguration, validateNextCss } from "./next-config.mjs";
import { randomUUID } from "node:crypto";
const root = process.cwd();
let dir,
  timer,
  app,
  server,
  turbo,
  refreshing,
  closing = false;
async function exit() {
  if (closing) return;
  closing = true;
  clearInterval(timer);
  const drained = server?.listening ? new Promise(resolve=>server.close(resolve)) : undefined;
  server?.closeAllConnections();
  try {
    await turbo?.close();
    await refreshing?.catch(() => {});
    await Promise.allSettled([drained, app?.close?.()]);
    if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  } finally {
    process.exit(0);
  }
}
function failureCode(error) {
  if(error?.code==="EADDRINUSE")return "PORT_BUSY";
  if(error?.code==="NEXT_CONFIG_UNSUPPORTED")return error.code;
  if(["NEXT_CONFIG_CHANGED","NEXT_BUILD_FAILED","NEXT_BUILD_TIMEOUT","NEXT_DEPENDENCIES_UNSUPPORTED"].includes(error?.message))return error.message;
  return "PREVIEW_FAILED";
}
process.once("disconnect", exit);
process.once("SIGTERM", exit);
process.once(
  "message",
  async ({
    session,
    mirror,
    studio,
    project,
    files,
    workspaceRoot,
    manifest,
    port,
    bundler,
    configuration,
  }) => {
    try {
      process.env.NEXT_TELEMETRY_DISABLED = "1";
      if (!["webpack","turbopack"].includes(bundler)) throw Error("PREVIEW_FAILED");
      const assertConfiguration = () => assertNextConfiguration(root, configuration, workspaceRoot);
      assertConfiguration();
      if (configuration.ephemeralAuthSecret) process.env.AUTH_SECRET=randomUUID()+randomUUID();
      const pkg = readFileSync(join(root, "package.json"));
      if (hash(pkg) !== manifest) throw Error();
      dir = mirror ?? mkdtempSync(join(tmpdir(), "quil-next-"));
      const base = [root, workspaceRoot].find((r) =>
        existsSync(join(r, "node_modules/next/package.json")),
      );
      if (bundler === "turbopack") mirrorTurboDependencies(join(base, "node_modules"), join(dir, "node_modules"));
      else symlinkSync(join(base, "node_modules"), join(dir, "node_modules"), "junction");
      writeFileSync(join(dir, "package.json"), pkg);
      materializeNextConfiguration(dir, configuration);
      nextAssets(root,dir,configuration.assets);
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
      const options = JSON.stringify(configuration.options);
      writeFileSync(join(dir, "next.config.mjs"), bundler === "turbopack"
        ? "export default {..." + options + ",turbopack:{root:" + JSON.stringify(dir) + "}};"
        : "export default {..." + options + ",webpack(config){const plugin=globalThis[Symbol.for(" + JSON.stringify(key) +
          ")];if(!plugin)throw Error('Quil compiler barrier unavailable');config.plugins.push(plugin);return config;}};");
      let generation = 0;
      // SSR may expose an edited element before its guest has downloaded the
      // code that watches for the next revision. Keep that compiler available
      // through the first matching poll, with a bound for abandoned frames.
      let loading;
      function servingFrame() {
        loading?.release();
        const gate=Promise.withResolvers();
        const timeout=setTimeout(release,5000);
        function release(){
          clearTimeout(timeout);
          if(loading?.release===release)loading=undefined;
          gate.resolve();
        }
        loading={release,promise:gate.promise};
      }
      const generationPath = "/__quil-next-generation/" + session;
      function refresh() {
        if (closing) return Promise.reject(Error("PREVIEW_FAILED"));
        if (!refreshing) refreshing = copy().finally(() => { refreshing = undefined; });
        return refreshing;
      }
      async function copy() {
          assertConfiguration();
          const changes = [];
          // All inputs share a bounded window for the writer's rename/link
          // transition. This never extends the command verification budget.
          const sourceDeadline = performance.now() + 1500;
          for (const [name, file] of files) {
            if (name==="tailwind.config.ts" && configuration.tailwind==="v3") continue;
            if (!safe(name)) throw Error();
            const path = join(root, name),
              output = join(dir, name);
            const { key, text } = await nextSource(path, versions.get(name), sourceDeadline);
            if (text === undefined) continue;
            if(turbo && loading){
              await loading.promise;
              if(closing)throw Error("PREVIEW_FAILED");
              return copy();
            }
            if (name.endsWith(".css")) validateNextCss(text, configuration);
            const marked = await mark(
              { environment: { name: "client" } },
              root,
              path,
              text,
              { ssr: false },
            );
            const css = name.endsWith(".module.css") ? markNextCss(text) : null;
            const globals = name.endsWith(".css") && !name.endsWith(".module.css") ? markNextGlobals(text) : null;
            const code = css?.code ?? globals?.code ?? marked?.code ?? text;
            const sites = [
              ...code.matchAll(/data-quil-site="([a-f0-9-]{36})"/g),
            ].map((m) => m[1]);
            if (css) registry.set(file, { css: true, moduleCss: true, nextCss: css.entries, revision: hash(text), output: hash(code) });
            else if (globals) registry.set(file, {css:true,nextGlobals:globals.entries,revision:hash(text),output:hash(code)});
            else if (sites.length)
              registry.set(file, {
                sites,
                revision: hash(text),
                output: hash(code),
              });
            else registry.delete(file);
            changes.push({ name, output, code, key });
          }
          assertConfiguration();
          if (changes.length) {
            // Stage all instrumentation before mutating the mirror. Writes
            // and generation publication run in one event-loop turn.
            await turbo?.quiesce();
            if(closing)throw Error("PREVIEW_FAILED");
            assertConfiguration();
            for (const {name, output, code, key} of changes) {
              mkdirSync(dirname(output), { recursive: true });
              writeFileSync(output, code);
              versions.set(name, key);
            }
            mkdirSync(dirname(entry), { recursive: true });
            generation++;
            writeFileSync(entry, previewModule(
              { studio, project, session, bundler, generation, generationPath, records: [...registry] }, driver));
            if (bundler === "webpack") barrier.changed([...changes.map(c => c.output), entry]);
            else if (turbo) await turbo.restart();
            if(process.connected)process.send({stage:"generation",generation});
            assertConfiguration();
          }
      }
      await refresh();
      process.send?.({stage:"mirror"});
      let first=true;
      const next = bundler === "webpack" ? createRequire(join(dir, "package.json"))("next") : null;
      server = createServer(async (req, res) => {
        if (closing) {res.writeHead(503);res.end();return;}
        try {
          if(first && req.headers.accept?.includes("text/html"))res.once("finish",()=>{
            if(first && !closing && process.connected && res.statusCode<400){first=false;process.send({stage:"first-response"});}
          });
          // Fresh navigations and RSC requests cannot bypass a pending
          // authored revision simply because the periodic poll has not run.
          // Static chunk bursts must not each rescan every authored file.
          // Navigations, RSC requests and generation polls remain barriers.
          const internal=(configuration.options.basePath??"")+"/_next/";
          const chunk=req.method==="GET" && req.url?.startsWith(internal+"static/");
          if (bundler === "turbopack") {
            // Release before waiting for refresh, which may itself be gated.
            if(req.url===generationPath && req.method==="GET" &&
               req.headers["x-quil-mounted"]===String(generation))loading?.release();
            if (!chunk) await refresh();
            else assertConfiguration();
            if (req.url === generationPath && req.method === "GET") {
              res.writeHead(200, {"Cache-Control":"no-store","Content-Type":"application/json"});
              res.end(JSON.stringify({generation}));
              return;
            }
            const iframe=req.headers["sec-fetch-dest"]==="iframe";
            turbo.request(req,res,iframe?servingFrame:undefined);
          } else {
            if (!req.url?.startsWith(internal)) {
              await refresh();
              await barrier.ready();
            } else assertConfiguration();
            await app.getRequestHandler()(req, res);
          }
        } catch (error) {
          if (!res.headersSent) res.writeHead(503, {"Cache-Control":"no-store"});
          res.end("Next preview unavailable: " + (["NEXT_BUILD_TIMEOUT","NEXT_BUILD_FAILED","NEXT_CONFIG_CHANGED"].includes(error.message) ? error.message : "PREVIEW_FAILED"));
        }
      });
      await new Promise((resolve, reject) =>
        server.once("error", reject).listen(port, "127.0.0.1", resolve),
      );
      const bound = server.address().port;
      if (bundler === "turbopack") {
        turbo = nextTurboServer(dir);
        server.on("upgrade",async (req,socket,head)=>{
          // HMR may reconnect between quiesce and compiler readiness.
          // Only forward once that generation has finished publishing.
          socket.once("error",()=>socket.destroy());
          try {
            await refreshing;
            if(closing || socket.destroyed)return socket.destroy();
            turbo.upgrade(req,socket,head);
          } catch { socket.destroy(); }
        });
        await turbo.restart();
      } else {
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
      }
      timer = setInterval(() => refresh().catch(error => {
        if(process.connected)process.send({error:failureCode(error)},exit);
        else void exit();
      }), 700);
      process.send({ ready: "http://127.0.0.1:" + bound });
    } catch (e) {
      if(process.connected)process.send({error:failureCode(e)},exit);
      else void exit();
    }
  },
);

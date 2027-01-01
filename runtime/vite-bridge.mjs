import { mappedGlobals, directGlobals } from "./vite-global-provenance.mjs";
import { previewModule } from "./preview-module.mjs";
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { mark } from "../dist/sites.mjs";

const digest = (text) => createHash("sha256").update(text).digest("hex");
const slash = (path) => path.replaceAll("\\", "/");

// Safe to pass to a trusted local agent. No studio bearer or launch grants.
export function bridgeOptions(lease, studio) {
  return {
    studio,
    project: lease.catalog.id,
    root: lease.root,
    files: lease.authored.map((name) => [name, lease.resolve(name).file]),
  };
}

export function quilVite({ studio, project, root, files, session }) {
  const instance = randomUUID();
  const path = "/__quil_" + (session ?? instance) + ".js";
  const styles = Object.fromEntries(
    files.map(([name, id]) => [slash(join(root, name)), id]),
  );
  const settings = {
    studio,
    project,
    session,
    styles: Object.fromEntries(
      Object.entries(styles).filter(([name]) => name.endsWith(".css")),
    ),
    instance,
  };
  const bridge = previewModule(
    settings,
    readFileSync(new URL("./vite-guest.js", import.meta.url), "utf8"),
  );
  return [
    {
      name: "quil-preview",
      enforce: "pre",
      apply: "serve",
      configResolved(config) {
        if (
          slash(realpathSync(config.root)) !== slash(root) ||
          config.base !== "/" ||
          config.server.host !== "127.0.0.1" ||
          config.server.https ||
          config.server.middlewareMode
        )
          throw Error(
            "Quil requires the selected root and loopback Vite with base /",
          );
      },
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          const meta = req.url === "/__quil/identity";
          if (!meta && req.url !== path) return next();
          res.writeHead(200, {
            "Content-Type": meta ? "application/json" : "text/javascript",
            "Cache-Control": "no-store",
          });
          res.end(
            meta
              ? JSON.stringify({
                  instance,
                  project,
                  studio,
                  root: digest(root),
                })
              : bridge,
          );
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
      transform: {
        order: "pre",
        async handler(code, id, options) {
          if (options?.ssr || !Object.hasOwn(styles, id)) return;
          const result = await mark(this, root, id, code, options);
          // Carry the pre-transform digest through Vite rather than hashing the disk
          // after the build. Skip transformed inputs we cannot identify.
          if (digest(code) !== digest(readFileSync(id)))
            return {
              ...result,
              code: result?.code ?? code,
              meta: { ...result?.meta, quilSource: null, quilSites: [] },
            };
          return {
            ...result,
            code: result?.code ?? code,
            meta: {
              ...result?.meta,
              quilSource: digest(code),
              quilCssLength: id.endsWith(".css") ? code.length : undefined,
              quilDirectCss: id.endsWith(".css") && !/@import\b/i.test(code),
              quilSites: [
                ...(result?.code ?? "").matchAll(
                  /data-quil-site="([a-f0-9-]{36})"/g,
                ),
              ].map((m) => m[1]),
            },
          };
        },
      },
    },
    {
      name: "quil-loaded-module",
      enforce: "post",
      apply: "serve",
      transform(code, id, options) {
        if (options?.ssr || !Object.hasOwn(styles, id)) return;
        const revision = this.getModuleInfo(id)?.meta?.quilSource;
        if (!revision || (id.endsWith(".css") && !code.includes("updateStyle")))
          return;
        const key = JSON.stringify(styles[id]);
        const css = id.endsWith(".css");
        const globals = css ? mappedGlobals(code,id,styles) : [];
        const direct = css && this.getModuleInfo(id)?.meta?.quilDirectCss === true && directGlobals(code,id,revision);
        const record = JSON.stringify({
          revision,
          globals,
          direct,
          sourceLength: direct ? this.getModuleInfo(id).meta.quilCssLength : undefined,
          output: digest(code),
          moduleCss: id.endsWith(".module.css"),
          sites: this.getModuleInfo(id).meta.quilSites,
        });
        return {
          code:
            code +
            "\n;{const q=(globalThis.__quilLoaded??=new Map()), entry=" +
            record +
            "; " +
            (id.endsWith(".css")
              ? "entry.style=Array.from(document.querySelectorAll('style[data-vite-dev-id]')).find(el=>el.dataset.viteDevId===" +
                JSON.stringify(id) +
                ");entry.text=entry.style?.textContent;entry.css=true;"
              : "") +
            "q.set(" +
            key +
            ",entry);import.meta.hot?.dispose(()=>{if(q.get(" +
            key +
            ")===entry) q.delete(" +
            key +
            ")});}\n",
          map: null,
        };
      },
    },
  ];
}

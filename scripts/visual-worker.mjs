import {settleFonts} from "./font-readiness.mjs";
// Vite is local to this worker. A reviewed Next server belongs to the supervisor.
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { stageWorkspace } from "./workspace.mjs";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
async function capture({
  nextOrigin,
  mount="",
  tmp,
  root,
  tree,
  baseline,
  files,
  width,
  route,
  scenario,
}) {
  const key = randomUUID();
  let browser;
  try {
    const executablePath =
      process.env.CHROMIUM ||
      [
        "/usr/bin/chromium",
        "/usr/bin/google-chrome",
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        join(
          process.env.ProgramFiles || "C:/Program Files",
          "Google/Chrome/Application/chrome.exe",
        ),
      ].find((p) => existsSync(p));
    browser = await chromium.launch({ executablePath, timeout: 5000 });
    async function shot(name, source) {
      const dir = nextOrigin
        ? null
        : stageWorkspace(join(tmp, name), root, tree, source);
      const server = nextOrigin
        ? null
        : await createServer({
            root: dir,
            plugins: [
              {
                name: "private-capture",
                configureServer(server) {
                  server.middlewares.use((req, res, next) => {
                    if (req.headers["x-quil-capture"] !== key) {
                      res.writeHead(403);
                      return res.end();
                    }
                    next();
                  });
                },
              },
            ],
            configFile: false,
            envFile: false,
            cacheDir: join(tmp, name + "-cache"),
            logLevel: "silent",
            css: { postcss: { plugins: [] } },
            server: {
              host: "127.0.0.1",
              port: 0,
              watch: null,
              hmr: false,
              cors: false,
              open: false,
            },
          });
      try {
        await server?.listen();
        const origin =
          nextOrigin ?? "http://127.0.0.1:" + server.httpServer.address().port;
        const page = await browser.newPage({
          viewport: {
            width,
            height: width === 390 ? 844 : width === 768 ? 1024 : 900,
          },
          reducedMotion: "reduce",
          serviceWorkers: "block",
        });
        page.setDefaultTimeout(nextOrigin ? 20000 : 5000);
        let failed = false;
        // Turbopack polls the generation endpoint every 500 ms. Track all
        // other requests through completion rather than waiting forever.
        const pending = new Set();
        let quietSince = Date.now();
        if (nextOrigin) {
          page.on("request", (r) => {
            if (
              new URL(r.url()).pathname.startsWith("/__quil-next-generation/")
            )
              return;
            pending.add(r);
          });
          for (const event of ["requestfinished", "requestfailed"])
            page.on(event, (r) => {
              if (pending.delete(r)) {
                quietSince = Date.now();
                if (
                  event === "requestfailed" &&
                  new URL(r.url()).pathname !== "/favicon.ico"
                )
                  failed = true;
              }
            });
        }
        page.on("pageerror", () => (failed = true));
        page.on("response", (r) => {
          if (r.status() >= 400 && !r.url().endsWith("/favicon.ico"))
            failed = true;
        });
        await page.route("**/*", (request) => {
          const url = new URL(request.request().url());
          if (url.origin === origin && request.request().method() === "GET")
            return request.continue({
              headers: {
                ...request.request().headers(),
                "x-quil-capture": key,
              },
            });
          failed = true;
          return request.abort();
        });
        await page.routeWebSocket("**/*", (ws) => {
          const u = new URL(ws.url());
          if (
            nextOrigin &&
            u.origin === origin.replace("http:", "ws:") &&
            [mount+"/_next/hmr", mount+"/_next/webpack-hmr"].includes(u.pathname)
          )
            ws.connectToServer();
          else ws.close();
        });
        const response = await page.goto(origin + route, { waitUntil: "load" });
        if (
          nextOrigin &&
          (!response?.ok() || response.request().redirectedFrom())
        )
          throw Error();
        if (nextOrigin) {
          await page.waitForFunction(() =>
            [...document.body.querySelectorAll("*")].some(
              (el) =>
                !el.closest("nextjs-portal,script,style") &&
                el.checkVisibility() &&
                Object.keys(el).some((key) => key.startsWith("__reactFiber$")),
            ),
          );
          await page.addStyleTag({
            content: "nextjs-portal {display:none!important}",
          });
        }
        await page.waitForFunction(
          () =>
            document.body?.innerText.trim() ||
            document.querySelector("canvas,svg,img"),
        );
        if (scenario) {
          await page.waitForFunction(
            (s) =>
              globalThis.__quilOfflineCases?.get(s.adapter)?.offline === true,
            scenario,
          );
          if (
            !(await page.evaluate((s) => {
              const provider = globalThis.__quilOfflineCases.get(s.adapter);
              return (
                provider.cases.some(
                  (c) =>
                    c.id === s.id &&
                    c.fixture === s.fixture &&
                    c.route === s.route &&
                    c.expected === s.expected,
                ) &&
                provider.apply(s.fixture, new AbortController().signal) === true
              );
            }, scenario))
          )
            throw Error();
          await page.waitForFunction((s) => {
            const nodes = [
              ...document.querySelectorAll("[data-quil-evidence]"),
            ].filter(
              (n) => n.getAttribute("data-quil-evidence") === s.expected,
            );
            return (
              nodes.length === 1 &&
              nodes[0].checkVisibility({
                opacityProperty: true,
                visibilityProperty: true,
              }) &&
              nodes[0].getBoundingClientRect().width > 0
            );
          }, scenario);
        }
        if (nextOrigin) {
          const deadline = Date.now() + 10000;
          while (pending.size || Date.now() - quietSince < 500) {
            if (Date.now() > deadline) throw Error("Next did not settle");
            await page.waitForTimeout(50);
          }
        } else await page.waitForLoadState("networkidle");
        await page.evaluate(settleFonts);
        await page.evaluate(async () => {
          await Promise.all([...document.images].filter(img=>img.getClientRects().length && img.loading!=="lazy").map(img=>img.decode()));
        });
        const png = await page.screenshot({
          animations: "disabled",
          caret: "hide",
        });
        if (
          failed ||
          pending.size ||
          page.url() !== origin + route ||
          png.length > 3000000 ||
          (await page
            .locator(
              "vite-error-overlay,#__next_error__,nextjs-portal [data-nextjs-dialog-overlay]",
            )
            .count())
        )
          throw Error();
        await page.close();
        return png.toString("base64");
      } finally {
        await server?.close();
      }
    }
    if (nextOrigin) return await shot("next", null);
    return {
      before: await shot("before", baseline),
      after: await shot("after", files),
    };
  } finally {
    await browser?.close();
  }
}
process.once("message", async (data) => {
  const result = await capture(data).catch(() => null);
  process.send(result, () => process.exit(result ? 0 : 1));
});

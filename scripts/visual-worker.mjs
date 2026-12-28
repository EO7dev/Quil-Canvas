// Run Vite outside the connector. Never load project plugins or env files here.
import { createServer } from "vite";
import { chromium } from "playwright-core";
import { mkdir, writeFile, symlink } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { randomUUID } from "node:crypto";
async function capture({ tmp, root, baseline, files, width, route, scenario }) {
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
      const dir = join(tmp, name);
      for (const [path, bytes] of source) {
        const target = join(dir, path);
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, bytes, { flag: "wx" });
      }
      await symlink(
        join(root, "node_modules"),
        join(dir, "node_modules"),
        "junction",
      );
      const server = await createServer({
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
        await server.listen();
        const origin = "http://127.0.0.1:" + server.httpServer.address().port;
        const page = await browser.newPage({
          viewport: {
            width,
            height: width === 390 ? 844 : width === 768 ? 1024 : 900,
          },
          reducedMotion: "reduce",
          serviceWorkers: "block",
        });
        page.setDefaultTimeout(5000);
        let failed = false;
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
        await page.routeWebSocket("**/*", (ws) => ws.close());
        await page.goto(origin + route, { waitUntil: "load" });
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
        await page.waitForLoadState("networkidle");
        await page.evaluate(() => document.fonts.ready);
        const png = await page.screenshot({
          animations: "disabled",
          caret: "hide",
        });
        if (
          failed ||
          page.url() !== origin + route ||
          png.length > 3000000 ||
          (await page.locator("vite-error-overlay").count())
        )
          throw Error();
        await page.close();
        return png.toString("base64");
      } finally {
        await server.close();
      }
    }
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

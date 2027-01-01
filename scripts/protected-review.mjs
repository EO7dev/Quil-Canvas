import { settleFonts } from "./font-readiness.mjs";
// Local fixture adapter only. RPC cannot supply service handles, credentials,
// setup callbacks or identities. Never use the running preview browser.
import { chromium } from "playwright-core";
import { launch } from "./agent-preview.mjs";
import { clean } from "./agent-files.mjs";

export function sameSubject(left, right) {
  const keys = ["account", "role", "record", "seed", "route", "revision"];
  return keys.every(
    (k) =>
      typeof left?.[k] === "string" &&
      left[k].length > 0 &&
      left[k] === right?.[k],
  );
}
export async function protectedReview({
  root,
  tree,
  baseline,
  files,
  route,
  width,
  fixture,
  live,
}) {
  const sides = [],
    images = {};
  const current = async () => {
    const [a, b] = await Promise.all(sides.map((s) => s.subject()));
    if (!sameSubject(a, b) || a.route !== route || !sameSubject(a, initial))
      throw Error("Fixture scope changed");
  };
  let initial;
  try {
    for (const key of ["before", "after"]) {
      const side = await fixture(key, route);
      sides.push(side);
      if (
        !side?.readOnly ||
        !side.services?.database ||
        !side.isolation ||
        side.services === live ||
        side.services.label === live.label
      )
        throw Error("Expected isolated fixture");
    }
    if (
      sides[0].isolation === sides[1].isolation ||
      sides[0].services === sides[1].services
    )
      throw Error("Shared service");
    initial = { ...(await sides[0].subject()) };
    await current();
    for (const [i, key] of ["before", "after"].entries()) {
      const side = sides[i];
      const draft = await launch(
        root,
        i ? files : baseline,
        "http://127.0.0.1:4200",
        false,
        tree,
        side.services,
      );
      try {
        const browser = await chromium.launch({
          executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
        });
        try {
          const context = await browser.newContext({
            viewport: { width, height: 820 },
            serviceWorkers: "block",
          });
          const login = await context.newPage();
          login.setDefaultTimeout(60000);
          await login.route("**/*", (r) =>
            new URL(r.request().url()).origin === draft.url
              ? r.continue()
              : r.abort(),
          );
          await side.signIn(login, draft.url);
          await login.close();
          const page = await context.newPage();
          page.setDefaultTimeout(60000);
          let failed = false;
          await page.route("**/*", (r) => {
            const req = r.request();
            if (
              new URL(req.url()).origin !== draft.url ||
              req.method() !== "GET"
            ) {
              failed = true;
              return r.abort();
            }
            return r.continue();
          });
          await page.routeWebSocket("**/*", (ws) => {
            const u = new URL(ws.url());
            if (
              u.origin === draft.url.replace("http:", "ws:") &&
              [
                draft.basePath + "/_next/hmr",
                draft.basePath + "/_next/webpack-hmr",
              ].includes(u.pathname)
            )
              ws.connectToServer();
            else {
              failed = true;
              ws.close();
            }
          });
          page.on("pageerror", () => (failed = true));
          page.on("response", (r) => {
            if (r.status() >= 400 && !r.url().endsWith("/favicon.ico"))
              failed = true;
          });
          const url = draft.url + route;
          const res = await page.goto(url);
          if (!res?.ok() || res.request().redirectedFrom())
            throw Error("Unexpected protected route");
          await page.addStyleTag({
            content: "nextjs-portal {display:none!important}",
          });
          const check = async () => {
            await current();
            if (
              page.url() !== url ||
              failed ||
              !sameSubject(initial, await side.observe(page)) ||
              (await page
                .locator(
                  "#__next_error__,nextjs-portal [data-nextjs-dialog-overlay]",
                )
                .count())
            )
              throw Error("Unverified protected render");
          };
          await page.waitForFunction(() =>
            [...document.querySelectorAll("main *")].some(
              (el) =>
                el.checkVisibility() &&
                Object.keys(el).some((k) => k.startsWith("__reactFiber$")),
            ),
          );
          await check();
          await page.evaluate(settleFonts);
          const png = await page.screenshot({
            animations: "disabled",
            caret: "hide",
          });
          await check();
          if (png.length > 3000000) throw Error("Image too large");
          images[key] = png.toString("base64");
        } finally {
          await browser.close();
        }
      } finally {
        try {
          await draft.close();
        } finally {
          clean(draft.base);
        }
      }
    }
    await current();
    return images;
  } finally {
    const results = await Promise.allSettled(
      sides.map(async (s) => s?.close()),
    );
    if (results.some((r) => r.status === "rejected"))
      throw Error("Fixture cleanup failed");
  }
}

import { join } from "node:path";
import { stageWorkspace } from "./workspace.mjs";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";
import { createRegistry } from "../dist/project.cjs";
import { supervisor } from "../runtime/supervisor.mjs";
import { startLocal } from "../runtime/local.mjs";
import { materialize, clean, ensure } from "./agent-files.mjs";

function ok(result) {
  ensure(result.ok, "Unable to open draft project");
  return result.value;
}
export async function launch(root, files, origin, edit, tree = root, services) {
  const base = materialize(new Map());
  let host, registry, editor;
  const close = async () => {
    await editor?.stop();
    await host?.close();
    await registry?.shutdown();
  };
  try {
    const dir = stageWorkspace(base, root, tree, files);
    registry = createRegistry(undefined, base);
    if (edit) {
      editor = await startLocal(dir, { hybrid: true, registry });
      return { dir, base, close, link: editor.url };
    }
    const [project] = ok(
      await registry.port.discover(ok(await registry.grant(dir))),
    );
    ensure(
      // Snapshot filters omit pnpm/yarn lockfiles. A reviewed Next launch
      // calls the installed compiler directly, without invoking a manager.
      project && (project.managers.length === 1 ||
        (project.framework==="next" && project.managers.length===0)),
      "Choose a single package manager for the draft",
    );
    const { id } = project;
    ok(await registry.port.selectWorkspace(id, project.managers[0]));
    host = supervisor(registry, () => id, origin, {services});
    const ticket = await host.handle("review", id, "dev");
    const server = await host.handle("launch", id, ticket.grant);
    return { dir, base, close, url: server.origin, basePath:server.basePath??"", trailingSlash:!!server.trailingSlash };
  } catch (e) {
    try {
      await close();
    } finally {
      clean(base);
    }
    throw Error(
      e.fault?.message ||
        (e.message?.startsWith("Choose a single") && e.message) ||
        "Draft launch failed. Check project dependencies and dev script.",
    );
  }
}
export async function verify(url, d, width) {
  const browser = await chromium.launch({
    executablePath:
      process.env.CHROMIUM ||
      [
        "/usr/bin/chromium",
        "/usr/bin/google-chrome",
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        join(
          process.env.ProgramFiles || "C:/Program Files",
          "Google/Chrome/Application/chrome.exe",
        ),
      ].find((p) => existsSync(p)),
    timeout: 6000,
  });
  try {
    const deadline = Date.now() + 40000;
    const reports = [],
      captures = [];
    let bytes = 0;
    for (const state of [{ route: d.route, label: "Default" }, ...d.states]) {
      const page = await browser.newPage({
        viewport: { width, height: 820 },
        serviceWorkers: "block",
      });
      page.setDefaultTimeout(3500);
      let error = false;
      page.on("pageerror", () => {
        error = true;
      });
      await page.route("**/*", (r) =>
        new URL(r.request().url()).origin === url ? r.continue() : r.abort(),
      );
      try {
        ensure(
          (
            await page.goto(url + state.route, {
              waitUntil: "domcontentloaded",
              // A cold dependency build can outlast an individual interaction.
              timeout: Math.max(1, Math.min(15000, deadline - Date.now())),
            })
          )?.ok(),
          "Navigation failed",
        );
        await page.waitForFunction(() => [...document.body.querySelectorAll("*")].some(el =>
          !el.closest("nextjs-portal,vite-error-overlay,script,style") &&
          Object.keys(el).some(k => k.startsWith("__reactFiber$")) &&
          el.checkVisibility({opacityProperty:true,visibilityProperty:true}) &&
          el.getClientRects().length && el.offsetWidth && el.offsetHeight
        ), undefined, { timeout: Math.max(1, Math.min(12000, deadline - Date.now())) });
        ensure(page.url()===url+state.route, "Unexpected redirect");
        for (const step of state.steps ?? []) {
          ensure(Date.now() < deadline, "Timeout");
          if (step.click) await page.locator(step.click).click();
          else await page.locator(step.fill).fill(step.value);
        }
        if (state.expect)
          await page.locator(state.expect).waitFor({ state: "visible" });
        else
          await page
            .locator("body")
            .filter({ hasText: /\S/ })
            .waitFor({ state: "visible" });
        ensure(
          !error &&
            new URL(page.url()).origin === url &&
            !(await page.locator("vite-error-overlay,#__next_error__,nextjs-portal [data-nextjs-dialog-overlay]").count()),
          "Render failed",
        );
        const shot = await page.screenshot({
          type: "jpeg",
          quality: 68,
          animations: "disabled",
          timeout: 3500,
        });
        if ((bytes += shot.length) < 900000)
          captures.push({ label: state.label, image: shot.toString("base64") });
        reports.push(state.label + (state.expect ? " ✓" : " (render only)"));
      } catch (error) {
        throw Error(
          "Check failed: " +
            state.label +
            (error.name === "TimeoutError"
              ? " — timed out waiting for route or state"
              : " — inspect route, console and selectors"),
        );
      } finally {
        await page.close();
      }
      ensure(Date.now() < deadline, "State check timed out");
    }
    return { report: width + "px · " + reports.join(", "), captures };
  } finally {
    await browser.close();
  }
}

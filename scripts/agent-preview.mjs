import { join } from "node:path";
import { existsSync, realpathSync, symlinkSync } from "node:fs";
import { chromium } from "playwright-core";
import { createRegistry } from "../dist/project.cjs";
import { supervisor } from "../runtime/supervisor.mjs";
import { startLocal } from "../runtime/local.mjs";
import { materialize, clean, ensure } from "./agent-files.mjs";

function ok(result) {
  ensure(result.ok, "Unable to open draft project");
  return result.value;
}
export async function launch(root, files, origin, edit) {
  const dir = materialize(files);
  let host, registry, editor;
  const close = async () => {
    await editor?.stop();
    await host?.close();
    await registry?.shutdown();
  };
  try {
    symlinkSync(
      realpathSync(join(root, "node_modules")),
      join(dir, "node_modules"),
      "junction",
    );
    if (edit) {
      editor = await startLocal(dir, { hybrid: true });
      return { dir, close, link: editor.url };
    }
    registry = createRegistry();
    const [{ id }] = ok(
      await registry.port.discover(ok(await registry.grant(dir))),
    );
    ok(await registry.port.selectWorkspace(id, "npm"));
    host = supervisor(registry, () => id, origin);
    const ticket = await host.handle("review", id, "dev");
    const server = await host.handle("launch", id, ticket.grant);
    return { dir, close, url: server.origin };
  } catch (e) {
    await close();
    clean(dir);
    throw Error(
      e.fault?.message ||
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
            })
          )?.ok(),
          "Navigation failed",
        );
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
            !(await page.locator("vite-error-overlay").count()),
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
      } catch {
        throw Error(
          "Check failed: " +
            state.label +
            " — inspect route, console and selectors",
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

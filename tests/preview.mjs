import { _electron, chromium } from "playwright-core";

// Use Quil's locked Chromium version when no standalone browser is available.
export async function openPreview(t, desktop = false) {
  if (!desktop && !process.env.QUIL_TEST_ELECTRON) {
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    });
    t.after(() => browser.close());
    return browser.newPage();
  }
  const app = await _electron.launch({
    args: [
      ...(process.env.HEADLESS
        ? ["--ozone-platform=headless", "--disable-gpu"]
        : []),
      "tests/fixtures/preview.cjs",
    ],
    timeout: 15000,
  });
  t.after(() => app.close());
  const page = await app.firstWindow();
  await page.setViewportSize({ width: 1280, height: 800 });
  return page;
}

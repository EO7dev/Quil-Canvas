import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { build } from "vite";
import tailwind from "@tailwindcss/vite";
export const theme =
  '@import "tailwindcss/utilities.css" layer(utilities) source(none);\n@source "./main.jsx";\n@theme { --spacing: 4px; --breakpoint-md: 768px; --breakpoint-lg: 1024px; }';
export const html =
  '<div id="root"></div><script type="module" src="/main.jsx"></script>';
export const sizes = [767, 768, 900, 1023, 1024, 1280];
export function ok(result) {
  assert.equal(result.ok, true, JSON.stringify(result.error));
  return result.value;
}
export async function materialize(root, jsx) {
  const files = { "index.html": html, "app.css": theme, "main.jsx": jsx };
  for (const [name, text] of Object.entries(files))
    await writeFile(join(root, name), text);
}
export async function matrix(page, jsx, routes = ["/billing"], extra = {}) {
  const root = await mkdtemp(resolve(".test-scope-build-"));
  try {
    await materialize(root, jsx);
    for (const [name, text] of Object.entries(extra))
      await writeFile(join(root, name), text);
    const bundle = await build({
      root,
      configFile: false,
      plugins: [tailwind()],
      logLevel: "error",
      build: { write: false, minify: false, cssMinify: false },
    });
    const output = bundle.output ?? bundle[0].output;
    const js = output.find((o) => o.type === "chunk" && o.isEntry).code;
    const css = output.find((o) => o.fileName.endsWith(".css")).source;
    assert.ok(
      css.includes("min-width: 768px") && css.includes("min-width: 1024px"),
    );
    assert.equal(css.includes("336px"), jsx.includes("336px"));
    assert.doesNotMatch(js, /data-quil-/);
    const rows = [];
    for (const route of routes) {
      await page.route(
        "http://127.0.0.1:39999/**",
        (r) =>
          r.fulfill({
            contentType: "text/html",
            body: "<style>" + css + '</style><div id="root"></div>',
          }),
        { times: 1 },
      );
      await page.goto("http://127.0.0.1:39999" + route);
      await page.addScriptTag({ type: "module", content: js });
      await page.locator("article").first().waitFor({ timeout: 5000 });
      for (const width of sizes) {
        await page.setViewportSize({ width, height: 900 });
        const items = await page.locator("article").evaluateAll((nodes) =>
          nodes.map((el) => ({
            id: el.id,
            width: el.offsetWidth,
            height: el.offsetHeight,
            x: el.offsetLeft,
            y: el.offsetTop,
            text: el.textContent,
            color: getComputedStyle(el).color,
            padding: getComputedStyle(el).padding,
            borderRadius: getComputedStyle(el).borderRadius,
          })),
        );
        rows.push({ route, width, items });
      }
    }
    return rows;
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

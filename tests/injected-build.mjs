import { createMapper } from "../src/engine/mapping/index.ts";
// Only the repository's known test fixture is rendered server-side. Run
// generated server code in a separate process, never in the mapper.
import { build } from "vite";
import { build as bundle } from "esbuild";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join, resolve } from "node:path";
import { writeFile, mkdtemp, rm } from "node:fs/promises";
import assert from "node:assert/strict";
import { html, sizes } from "./shared-preview.mjs";
const exec = promisify(execFile);
export async function hydrate(page, text, disagree = false) {
  const root = await mkdtemp(resolve(".test-hydrated-"));
  try {
    const source = text.slice(0, text.indexOf("createRoot(document"));
    const emotion = text.includes("@emotion/styled");
    const app = emotion
      ? "<CacheProvider value={cache}><App/></CacheProvider>"
      : "<App/>";
    const setup = emotion
      ? 'import createCache from "@emotion/cache"; import {CacheProvider} from "@emotion/react"; const cache=createCache({key:"css"});'
      : "";
    const server =
      source +
      setup +
      `
 import {renderToString} from "react-dom/server"
 globalThis.location={pathname:process.argv[2]}
 ${
   emotion
     ? `import createEmotionServer from "@emotion/server/create-instance"
 const {extractCriticalToChunks,constructStyleTagsFromChunks}=createEmotionServer(cache)
 const body=renderToString(${app})
 const head=constructStyleTagsFromChunks(extractCriticalToChunks(body))`
     : `import {ServerStyleSheet} from "styled-components"
 const sheet=new ServerStyleSheet()
 const body=renderToString(sheet.collectStyles(<App/>))
 const head=sheet.getStyleTags()
 sheet.seal()`
 }
 console.log(JSON.stringify({body,head}))`;
    const client =
      source +
      setup +
      `
 import {hydrateRoot} from "react-dom/client"
 hydrateRoot(document.getElementById('root'),${app},{onRecoverableError:()=>document.body.dataset.error="mismatch"})`;
    await writeFile(join(root, "main.jsx"), client);
    await writeFile(join(root, "index.html"), html);
    await bundle({
      stdin: { contents: server, resolveDir: root, loader: "jsx" },
      bundle: true,
      platform: "node",
      format: "cjs",
      packages: "external",
      outfile: join(root, "server.cjs"),
      logLevel: "silent",
    });
    const mapper = await createMapper(root, ["main.jsx"], ["index.html"], {
      cssInJs: true,
      react: true,
    });
    assert.equal(mapper.ok, true);
    const result = await build({
      root,
      plugins: [mapper.value.plugin],
      configFile: false,
      logLevel: "error",
      build: { write: false },
    }).finally(() => mapper.value.close());
    for (const output of result.output ?? result[0].output)
      assert.doesNotMatch(
        String(output.code ?? output.source),
        /data-quil-|virtual:quil-caller|quil-session/,
      );
    const script = (result.output ?? result[0].output).find(
      (o) => o.type === "chunk" && o.isEntry,
    ).code;
    assert.doesNotMatch(script, /data-quil-|virtual:quil-caller/);
    const samples = [];
    for (const route of ["/billing", "/reports"]) {
      const { stdout } = await exec(
        process.execPath,
        [join(root, "server.cjs"), route],
        { env: { ...process.env, NODE_ENV: "production" }, timeout: 10000 },
      );
      const { body, head } = JSON.parse(stdout);
      assert.match(body, /Balance/);
      assert.ok(head.includes("320px") || head.includes("336px"));
      await page.goto("about:blank");
      await page.route(
        "http://127.0.0.1:39997/**",
        (r) =>
          r.fulfill({
            contentType: "text/html",
            body:
              head +
              '<div id="root">' +
              (disagree ? body.replace("Balance", "Other") : body) +
              "</div>",
          }),
        { times: 1 },
      );
      await page.goto("http://127.0.0.1:39997" + route);
      const el = page.locator("article").first();
      const first = await el.elementHandle();
      await page.addScriptTag({ type: "module", content: script });
      await el.click({ timeout: 5000 });
      await page.waitForFunction(
        () =>
          document.querySelector("article").textContent.includes("1") ||
          document.body.dataset.error,
        {},
        { timeout: 5000 },
      );
      if (
        !(await first.evaluate(
          (node) => node.isConnected && !document.body.dataset.error,
        ))
      )
        throw Error("Hydration mismatch");
      for (const width of sizes) {
        await page.setViewportSize({ width, height: 800 });
        const items = await page.locator("article").evaluateAll((nodes) =>
          nodes.map((el) => ({
            id: el.id,
            width: el.offsetWidth,
            height: el.offsetHeight,
            x: el.offsetLeft,
            y: el.offsetTop,
            text: el.textContent,
          })),
        );
        assert.equal(items[0].text, "Balance 1");
        samples.push({ width, route, items });
      }
    }
    return samples;
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

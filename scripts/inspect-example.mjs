// Runs only the bundled example. The engine itself never starts project scripts.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { createMapper } from "../src/engine/mapping/index.ts";

function requireResult(result) {
  if (!result.ok)
    throw Error(
      [result.error.code, result.error.message, result.error.nextAction].join(
        " ",
      ),
    );
  return result.value;
}
const root = resolve("example");
const mapper = requireResult(
  await createMapper(root, ["cards.tsx", "cards.css", "base.css"]),
);
const cacheDir = await mkdtemp(join(tmpdir(), "quil-inspection-"));
let server, browser;
try {
  server = await createServer({
    root,
    configFile: false,
    cacheDir,
    plugins: [mapper.plugin],
    server: { host: "127.0.0.1", port: 0 },
  });
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  });
  const page = await browser.newPage();
  const url = server.resolvedUrls.local[0];
  await page.goto(url);
  const card = page.locator("#operating");
  await card.waitFor({ timeout: 10000 });
  const session = requireResult(await mapper.attach(page, new URL(url).origin));
  const { x, y, width, height } = await card.boundingBox();
  const selection = requireResult(
    await session.select({ x: x + width / 2, y: y + height / 2 }),
  );
  if (!selection) throw Error("No element at the center of the card");
  const { jsx, observation } = selection;
  const binding = requireResult(
    await session.mapping.resolve(observation, "width", "instance"),
  );
  console.log(JSON.stringify({ jsx, binding }, null, 2));
  await session.detach();
} finally {
  mapper.close();
  await Promise.all([browser?.close(), server?.close()]);
  await rm(cacheDir, { recursive: true, force: true });
}

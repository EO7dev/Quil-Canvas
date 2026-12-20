import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer, build } from "vite";
import { transform } from "esbuild";
import { resolve, join } from "node:path";
import { readFile, cp, rm, mkdtemp } from "node:fs/promises";
import { createMapper } from "../src/engine/mapping/index.ts";

const files = [
  "Transformed.jsx",
  "main.tsx",
  "Row.jsx",
  "Heading.js",
  "Label.ts",
  "styles.css",
];
function ok(r) {
  assert.ok(r.ok, JSON.stringify(r.error));
  return r.value;
}
function fault(r, code) {
  assert.equal(r.ok, false);
  assert.equal(r.error.code, code, r.error.message);
  assert.ok(r.error.nextAction);
}
test("real Vite development and production", async (t) => {
  const dir = await mkdtemp(resolve(".test-mapping-"));
  const root = join(dir, "app");
  await cp("tests/fixtures/mapping", root, { recursive: true });
  const mapper = ok(await createMapper(root, files));
  // The fixture enables JSX in .js and .ts in both dev and production.
  // Quil never changes the host project's configured syntax in a build.
  const syntax = {
    name: "fixture-jsx",
    enforce: "pre",
    async transform(code, id) {
      if (!id.endsWith("/Label.ts") && !id.endsWith("/Heading.js")) return;
      const value = await transform(code, {
        loader: id.endsWith(".ts") ? "tsx" : "jsx",
        sourcefile: id,
        sourcemap: "external",
        jsx: "automatic",
      });
      return { code: value.code, map: JSON.parse(value.map) };
    },
  };
  const config = {
    root,
    configFile: false,
    cacheDir: join(dir, "cache"),
    plugins: [
      {
        name: "fixture-without-map",
        enforce: "pre",
        transform(code, id) {
          if (id.endsWith("/Transformed.jsx"))
            return { code: code.replace("Before", "After"), map: null };
        },
      },
      mapper.plugin,
      syntax,
    ],
    logLevel: "error",
    optimizeDeps: {
      noDiscovery: true,
      include: [
        "react",
        "react-dom/client",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
      ],
    },
  };

  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  });
  let server;
  t.after(async () => {
    mapper.close();
    await browser.close();
    await server?.close();
    await rm(dir, { recursive: true, force: true });
  });
  server = await createServer({
    ...config,
    server: { host: "127.0.0.1", port: 0 },
  });
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => {
    console.error(e.message);
    errors.push(e.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text().slice(0, 300));
  });
  await page.goto(origin);
  await page.locator("#unique").waitFor({ timeout: 5000 });
  const session = ok(await mapper.attach(page, origin));
  async function pick(selector) {
    const node = page.locator(selector).first();
    await node.scrollIntoViewIfNeeded();
    const box = await node.boundingBox();
    return ok(
      await session.select({
        x: box.x + box.width / 2,
        y: box.y + box.height / 2,
      }),
    );
  }
  const map = session.mapping.resolve;
  const cssPath = join(root, "styles.css");
  const css = await readFile(cssPath, "utf8");
  const originals = await Promise.all(
    files.map((f) => readFile(join(root, f))),
  );
  const point = async (selector) =>
    page
      .locator(selector)
      .first()
      .evaluate((node) => {
        const r = node.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      });
  async function shared(o, prop) {
    const review = ok(await session.reviewShared(o, prop));
    ok(await session.confirmShared(review.id));
    return ok(await map(o, prop, "shared"));
  }
  await t.test(
    "exact UTF-16 spans, specificity, source order, importance and breakpoint",
    async () => {
      const { observation: o, jsx } = await pick("#unique");
      assert.equal(jsx.file, "main.tsx");
      assert.equal(jsx.component, "Demo");
      for (const [property, index, value] of [
        ["width", css.indexOf("302px"), "302px"],
        ["height", css.lastIndexOf("40px"), "40px"],
        ["padding", css.indexOf("8px !"), "8px"],
        ["justify-self", css.indexOf("center"), "center"],
      ]) {
        const result = ok(await map(o, property, "instance"));
        assert.equal(result.owner.file, "styles.css");
        assert.equal(result.span.start, index);
        assert.equal(css.slice(result.span.start, result.span.end), value);
        assert.deepEqual(
          result.dependencies,
          files.map((file, i) => ({
            file,
            revision: createHash("sha256").update(originals[i]).digest("hex"),
          })),
        );
        assert.deepEqual(
          result.owner,
          result.dependencies.find((d) => d.file === "styles.css"),
        );
        assert.deepEqual(result.affected, [o.target.instance]);
      }
      await page.setViewportSize({ width: 500, height: 800 });
      fault(await map(o, "width", "instance"), "STALE_TARGET");
      const next = (await pick("#unique")).observation;
      assert.equal(
        ok(await map(next, "width", "instance")).span.start,
        css.lastIndexOf("302px"),
      );
    },
  );
  await t.test(
    "JS, TS, JSX and TSX with literal, repeated and dynamic text",
    async () => {
      for (const [selector, file, text] of [
        ["h1", "Heading.js", "Billing 🌱"],
        ["strong", "Label.ts", "Summary"],
        ["#unique", "main.tsx", "Unique"],
      ]) {
        const { observation: o, jsx } = await pick(selector);
        const binding = ok(await map(o, "text", "instance"));
        assert.equal(binding.owner.file, file);
        const raw = await readFile(join(root, file), "utf8");
        assert.equal(raw.slice(binding.span.start, binding.span.end), text);
        assert.ok(
          raw.slice(jsx.opening.start, jsx.opening.end).startsWith("<"),
        );
      }
      const { observation: o, jsx } = await pick("article span");
      assert.equal(jsx.component, "Row");
      assert.equal(jsx.file, "Row.jsx");
      assert.equal(jsx.invocationCandidates.length, 1);
      const [candidate] = jsx.invocationCandidates;
      assert.equal(candidate.file, "main.tsx");
      const main = await readFile(join(root, candidate.file), "utf8");
      assert.equal(
        main.slice(candidate.opening.start, candidate.opening.end),
        "<Row key={index} index={index} />",
      );
      fault(await map(o, "text", "instance"), "SCOPE_REQUIRED");
      assert.equal((await shared(o, "text")).affected.length, 20);
      fault(
        await map((await pick("article b")).observation, "text", "instance"),
        "DYNAMIC_SOURCE",
      );
      assert.equal(await page.locator("aside").textContent(), "After");
      fault(
        await map((await pick("aside")).observation, "text", "instance"),
        "UNMAPPED",
      );
      fault(
        await map((await pick("small")).observation, "width", "instance"),
        "UNMAPPED",
      );
    },
  );
  await t.test(
    "20 instances require fresh, property-specific shared review",
    async () => {
      const widths = () =>
        page
          .locator("article")
          .evaluateAll((rows) =>
            rows.map((r) => [getComputedStyle(r).width, r.offsetWidth]),
          );
      const before = await widths();
      assert.deepEqual(before, Array(20).fill(["225px", 227]));
      const first = await pick("article");
      const next = await pick("article:nth-of-type(2)");
      assert.equal(first.observation.target.site, next.observation.target.site);
      assert.notEqual(
        first.observation.target.instance,
        next.observation.target.instance,
      );
      fault(await map(first.observation, "width", "instance"), "STALE_TARGET");
      const o = next.observation;
      fault(await map(o, "width", "instance"), "SCOPE_REQUIRED");
      fault(await map(o, "width", "shared"), "SCOPE_REQUIRED");
      fault(await map(o, "width", "all"), "INVALID_INPUT");
      fault(await map(o, "left", "instance"), "INVALID_INPUT");
      const review = ok(await session.reviewShared(o, "width"));
      assert.equal(new Set(review.affected).size, 20);
      assert.ok(review.affected.includes(o.target.instance));
      assert.match(review.summary, /20 mounted/);
      ok(await session.confirmShared(review.id));
      fault(await map(o, "padding", "shared"), "SCOPE_REQUIRED");
      const result = await shared(o, "width");
      assert.deepEqual(result.affected, review.affected);
      fault(await map(o, "width", "shared"), "SCOPE_REQUIRED");
      const expired = ok(await session.reviewShared(o, "width"));
      await pick("#unique");
      fault(await session.confirmShared(expired.id), "SCOPE_REQUIRED");
      assert.equal(await page.locator("article").count(), 20);
      assert.deepEqual(await widths(), before);
      assert.equal(css.slice(result.span.start, result.span.end), "225px");
    },
  );
  await t.test(
    "explicit inheritance identifies the parent and all affected descendants",
    async () => {
      const o = (await pick("button")).observation;
      fault(await map(o, "width", "instance"), "SCOPE_REQUIRED");
      const result = await shared(o, "width");
      assert.equal(result.span.start, css.indexOf("120px"));
      assert.deepEqual(
        new Set(result.affected),
        new Set([o.parent, o.target.instance]),
      );
    },
  );
  await t.test(
    "inline inheritance cannot hide affected descendants",
    async () => {
      const child = page.locator("article span").first();
      await child.evaluate((el) => (el.style.width = "inherit"));
      try {
        const o = (await pick("article")).observation;
        fault(await session.reviewShared(o, "width"), "AMBIGUOUS_SOURCE");
      } finally {
        await child.evaluate((el) => el.removeAttribute("style"));
      }
    },
  );
  await t.test("stale approval on remount and CSSOM mutation", async () => {
    const o = (await pick("article")).observation;
    const review = ok(await session.reviewShared(o, "width"));
    await page
      .locator("article")
      .first()
      .evaluate((node) => node.replaceWith(node.cloneNode(true)));
    fault(await session.confirmShared(review.id), "STALE_TARGET");
    const fresh = (await pick("article")).observation;
    assert.notEqual(fresh.target.instance, o.target.instance);
    await page.evaluate(() =>
      document.styleSheets[0].insertRule(".row {width: 225px}", 0),
    );
    fault(await map(fresh, "width", "instance"), "STALE_TARGET");
    fault(
      await map((await pick("article")).observation, "width", "instance"),
      "AMBIGUOUS_SOURCE",
    );
    await page.evaluate(() => document.styleSheets[0].deleteRule(0));
  });
  await t.test(
    "unsupported styles do not disable text inspection or permit guessed ownership",
    async () => {
      const style = await page.addStyleTag({
        content: "#unique {width:302px}",
      });
      try {
        const o = (await pick("#unique")).observation;
        fault(await map(o, "width", "instance"), "UNSUPPORTED");
        ok(await map(o, "text", "instance"));
      } finally {
        await style.evaluate((el) => el.remove());
      }
      await page
        .locator("#unique")
        .evaluate((el) => (el.style.width = "302px"));
      fault(
        await map((await pick("#unique")).observation, "width", "instance"),
        "AMBIGUOUS_SOURCE",
      );
      await page
        .locator("#unique")
        .evaluate((el) => el.removeAttribute("style"));
      const fresh = (await pick("#unique")).observation;
      fault(await map(fresh, "border-radius", "instance"), "DYNAMIC_SOURCE");
      fault(await map({ ...fresh }, "width", "instance"), "STALE_TARGET");
    },
  );
  await t.test(
    "reject CSS ignored by the browser rather than bind a dropped declaration",
    async () => {
      const o = (await pick("h1")).observation;
      assert.equal(o.computed.width, "102px");
      const radius = ok(await map(o, "border-radius", "instance"));
      assert.equal(css.slice(radius.span.start, radius.span.end), "7px");
      fault(await map(o, "width", "instance"), "AMBIGUOUS_SOURCE");
      fault(await map(o, "padding", "instance"), "UNMAPPED");
    },
  );
  await t.test(
    "an approved shared scope expires if its affected set changes",
    async () => {
      const o = (await pick("article")).observation;
      const review = ok(await session.reviewShared(o, "width"));
      ok(await session.confirmShared(review.id));
      await page
        .locator("article")
        .last()
        .evaluate((el) => el.classList.remove("row"));
      fault(await map(o, "width", "shared"), "STALE_TARGET");
      await page
        .locator("article")
        .last()
        .evaluate((el) => el.classList.add("row"));
      fault(await map(o, "width", "shared"), "STALE_TARGET");
    },
  );
  await t.test(
    "a race against reselection, bad coordinates and a disconnected bridge",
    async () => {
      const o = (await pick("#unique")).observation;
      const xy = await point("h1");
      const delayed = map(o, "width", "instance");
      await session.select(xy);
      fault(await delayed, "STALE_TARGET");
      fault(await session.select({ x: NaN, y: 0 }), "INVALID_INPUT");
      assert.equal(ok(await session.select({ x: -1, y: -1 })), null);
      fault(await mapper.attach(page, "https://example.org"), "TRUST_REQUIRED");
      const other = ok(await createMapper(root, files));
      fault(await other.attach(page, origin), "BRIDGE_UNAVAILABLE");
      other.close();
      const before = (await pick("#unique")).observation;
      await page.reload();
      fault(await map(before, "width", "instance"), "BRIDGE_UNAVAILABLE");
      await page.locator("#unique").waitFor();
    },
  );
  await t.test("production output and project source stay clean", async () => {
    const bundle = await build({
      ...config,
      build: { write: false, minify: false },
    });
    const output = [bundle].flat().flatMap((b) => b.output);
    assert.ok(output.some((asset) => asset.fileName === "index.html"));
    const modules = output.flatMap((asset) => Object.keys(asset.modules ?? {}));
    assert.ok(modules.some((id) => id.endsWith("main.tsx")));
    for (const id of modules) {
      assert.doesNotMatch(
        id.replaceAll("\\", "/"),
        /src\/engine\/|playwright-core|quil-read-only/,
      );
    }
    for (const asset of output)
      assert.doesNotMatch(
        String(asset.code ?? asset.source),
        /data-quil-site|quil-session|quil-read-only/,
      );
    assert.deepEqual(
      await Promise.all(files.map((f) => readFile(join(root, f)))),
      originals,
    );
  });
  await t.test(
    "explicit invalidation and late dependency changes",
    async () => {
      const second = ok(await mapper.attach(page, origin));
      const xy = await point("#unique");
      const o = ok(await second.select(xy)).observation;
      const delayed = second.mapping.resolve(o, "width", "instance");
      second.mapping.invalidate(o.target.frame.project, "styles.css");
      fault(await delayed, "STALE_REVISION");
      fault(
        await second.mapping.resolve(o, "width", "instance"),
        "STALE_REVISION",
      );
      mapper.close();
      fault(await second.select(xy), "STALE_TARGET");
    },
  );
  await t.test(
    "a dependency changes on disk while a real bridge reply is in flight",
    async () => {
      const fresh = ok(await createMapper(root, files));
      const dev = await createServer({
        ...config,
        plugins: [fresh.plugin, syntax],
        server: { host: "127.0.0.1", hmr: false, port: 0 },
      });
      try {
        await dev.listen();
        const address = new URL(dev.resolvedUrls.local[0]).origin;
        await page.goto(address);
        await page.locator("#unique").waitFor();
        const api = ok(await fresh.attach(page, address));
        const o = ok(await api.select(await point("#unique"))).observation;
        const delayed = api.mapping.resolve(o, "width", "instance");
        const external = css + "\n/* external edit */";
        writeFileSync(cssPath, external);
        fault(await delayed, "STALE_REVISION");
        fault(
          await api.mapping.resolve(o, "width", "instance"),
          "STALE_REVISION",
        );
        assert.equal(await readFile(cssPath, "utf8"), external);
      } finally {
        fresh.close();
        await dev.close();
      }
    },
  );
  assert.deepEqual(errors, []);
});

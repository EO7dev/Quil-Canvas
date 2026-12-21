import { test } from "node:test";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import {
  cp,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { createServer } from "vite";
import { createMapper } from "../src/engine/mapping/index.ts";
import { openPreview } from "./preview.mjs";
import { component, impact, routes, spans, widths } from "./scope-manifest.mjs";

const fixture = "tests/fixtures/scope";

async function snapshot(root) {
  const files = await readdir(root, { recursive: true, withFileTypes: true });
  return Object.fromEntries(
    await Promise.all(
      files
        .filter((f) => f.isFile())
        .map(async (f) => {
          const path = join(f.parentPath, f.name);
          return [path, await readFile(path)];
        }),
    ),
  );
}
function ok(result) {
  assert.equal(result.ok, true, JSON.stringify(result.error));
  return result.value;
}
function refused(result, code) {
  assert.equal(result.ok, false);
  assert.equal(result.error.code, code);
  assert.ok(result.error.nextAction.trim());
}
function checkOwner(binding, key) {
  const [file, start, end] = spans[key];
  assert.deepEqual(
    [binding.owner.file, binding.span.start, binding.span.end],
    [file, start, end],
    "wrong authored owner",
  );
}
function checkScope(actual, scope) {
  const expected = Object.fromEntries(
    [...impact.global, "other"].map((id) => [
      id,
      impact[scope].includes(id) ? 336 : 320,
    ]),
  );
  assert.deepEqual(actual, expected, "changed the wrong instances");
}

// Build each positive and negative control from a fresh disposable copy.
// Mutate before the server starts, without invoking any Quil write operation.
async function control(root, key) {
  const [file, start, end, original] = spans[key === "leak" ? "page" : key];
  const path = join(root, file);
  const css = await readFile(path, "utf8");
  assert.equal(css.slice(start, end), original);
  let next = css.slice(0, start) + "336px" + css.slice(end);
  if (key === "leak") next = next.replace("#billing {", "main {");
  await writeFile(path, next);
}

async function serve(page, variant, run) {
  const dir = await mkdtemp(resolve(".test-scope-"));
  const root = join(dir, "project");
  let server, mapper;
  try {
    await cp(fixture, root, { recursive: true });
    if (variant !== "plain" && variant !== "instrumented")
      await control(root, variant);
    const before = await snapshot(root);
    if (variant === "instrumented") {
      mapper = ok(
        await createMapper(root, [
          "main.jsx",
          component,
          "other.jsx",
          "Unmapped.jsx",
          "scope.css",
        ]),
      );
    }
    server = await createServer({
      root,
      configFile: false,
      cacheDir: join(dir, "cache"),
      logLevel: "error",
      server: { host: "127.0.0.1", port: 0, hmr: false },
      optimizeDeps: {
        noDiscovery: true,
        include: [
          "react",
          "react-dom/client",
          "react/jsx-runtime",
          "react/jsx-dev-runtime",
        ],
      },
      plugins: [
        {
          name: "missing-map",
          enforce: "pre",
          transform(code, id) {
            if (id.endsWith("/Unmapped.jsx"))
              return { code: code.replace("Before", "After"), map: null };
          },
        },
        mapper?.plugin,
      ],
    });
    await server.listen();
    const origin = new URL(server.resolvedUrls.local[0]).origin;
    async function visit(path) {
      await page.goto(origin + path);
      await page.locator("#probe").waitFor();
      assert.equal(await page.locator("aside").textContent(), "After");
      assert.equal(
        (await page.locator("[data-quil-site]").count()) > 0,
        !!mapper,
      );
    }
    await run({
      visit,
      attach: async () => ok(await mapper.attach(page, origin)),
    });
    await page.goto("about:blank");
    assert.deepEqual(
      await snapshot(root),
      before,
      "project changed during inspection",
    );
  } finally {
    mapper?.close();
    await server?.close();
    await rm(dir, { recursive: true, force: true });
  }
}

async function measure(page, visit) {
  const actual = {};
  for (const [route, ids] of Object.entries(routes)) {
    await visit(route);
    const cards = await page
      .locator("article")
      .evaluateAll((nodes) =>
        nodes.map((n) => [n.id, n.getBoundingClientRect().width]),
      );
    assert.deepEqual(
      cards.map(([id]) => id),
      [...ids, "other"],
    );
    assert.deepEqual(cards.at(-1), ["other", 320]);
    Object.assign(actual, Object.fromEntries(cards));
  }
  return actual;
}

async function rendering(page, visit) {
  const records = [];
  for (const path of [
    "/billing/42",
    "/billing/99?hidden&override",
    "/reports",
    "/billing/42?module&generated",
  ]) {
    await visit(path);
    const capture = () =>
      page.locator("body *:not(script)").evaluateAll((nodes) =>
        nodes.map((n) => {
          const { x, y, width, height } = n.getBoundingClientRect();
          return [n.localName, n.id, n.textContent, x, y, width, height];
        }),
      );
    records.push(await capture());
    await page.locator("#remount").click();
    await page.getByText("Count 1", { exact: true }).waitFor();
    records.push(await capture());
  }
  return records;
}

async function pick(page, session, selector) {
  const locator = page.locator(selector).first();
  await locator.evaluate((node) => node.scrollIntoView({ block: "center" }));
  const { x, y, width, height } = await locator.boundingBox();
  return ok(await session.select({ x: x + width / 2, y: y + height / 2 }));
}

test("independent scope and owner controls", { timeout: 120000 }, async (t) => {
  const pristine = await snapshot(fixture);
  for (const [file, start, end, literal] of Object.values(spans)) {
    assert.equal(
      pristine[join(fixture, file)].toString().slice(start, end),
      literal,
      file + " @" + start,
    );
  }
  const page = await openPreview(t, true);
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("requestfailed", (r) => errors.push([r.url(), r.failure()]));
  page.on("response", (r) => {
    if (r.status() >= 400) errors.push([r.url(), r.status()]);
  });
  const screen = async (width) => page.setViewportSize({ width, height: 1000 });
  await screen(900);
  let baseline;
  await t.test(
    "uninstrumented geometry, interactions and unchanged project",
    async () => {
      await serve(page, "plain", async ({ visit }) => {
        const initial = await measure(page, visit);
        assert.deepEqual(initial, {
          b1: 320,
          b2: 320,
          b3: 320,
          r1: 320,
          r2: 320,
          other: 320,
        });
        baseline = await rendering(page, visit);
      });
    },
  );
  for (const scope of ["instance", "page", "global", "wrongInstance", "leak"]) {
    await t.test("isolated CSS control: " + scope, async () => {
      await serve(page, scope, async ({ visit }) => {
        const actual = await measure(page, visit);
        if (scope === "wrongInstance") {
          assert.deepEqual(actual, {
            b1: 320,
            b2: 336,
            b3: 320,
            r1: 320,
            r2: 320,
            other: 320,
          });
          assert.throws(
            () => checkScope(actual, "instance"),
            /wrong instances/,
          );
        } else if (scope === "leak") {
          checkScope(actual, "global");
          assert.throws(() => checkScope(actual, "page"), /wrong instances/);
        } else {
          checkScope(actual, scope);
          await visit("/billing/99?override");
          const widths = await page
            .locator("article")
            .evaluateAll((nodes) =>
              nodes.map((n) => n.getBoundingClientRect().width),
            );
          assert.deepEqual(widths, [
            336,
            scope === "instance" ? 320 : 336,
            300,
            320,
          ]);
        }
      });
    });
  }
  await serve(page, "instrumented", async ({ visit, attach }) => {
    await t.test(
      "instrumentation preserves text, layout and interactions",
      async () => {
        assert.deepEqual(await rendering(page, visit), baseline);
      },
    );
    await t.test(
      "equal computed pixels cannot substitute for the exact source span",
      async () => {
        await visit("/billing/42");
        const session = await attach();
        for (const [width, expected] of widths) {
          await screen(width);
          const { observation: o } = await pick(page, session, "#probe");
          assert.equal(o.computed.width, "302px");
          const binding = ok(
            await session.mapping.resolve(o, "width", "instance"),
          );
          checkOwner(binding, expected);
          assert.throws(
            () => checkOwner(binding, expected === "wide" ? "narrow" : "wide"),
            /wrong authored owner/,
          );
        }
        const { observation: o } = await pick(page, session, "#probe");
        await page.locator("#remount").click();
        await page.getByText("Count 1", { exact: true }).waitFor();
        refused(
          await session.mapping.resolve(o, "width", "instance"),
          "STALE_TARGET",
        );
        const fresh = await pick(page, session, "#probe");
        assert.notEqual(fresh.observation.target.instance, o.target.instance);
        assert.deepEqual(fresh.observation.bounds, o.bounds);
        await session.detach();
      },
    );
    await t.test(
      "repeated rows, ambiguous callers, missing map and disabled scope",
      async () => {
        await visit("/billing/99?hidden&override");
        const session = await attach();
        const { jsx, observation } = await pick(
          page,
          session,
          "main > button:not(#remount)",
        );
        assert.deepEqual(
          jsx.invocationCandidates.map((v) => [
            v.file,
            v.opening.start,
            v.opening.end,
          ]),
          [spans.callerA.slice(0, 3), spans.callerB.slice(0, 3)],
        );
        refused(
          await session.mapping.resolve(observation, "text", "instance"),
          "SCOPE_REQUIRED",
        );
        const row = await pick(page, session, "section");
        refused(
          await session.mapping.resolve(row.observation, "text", "instance"),
          "SCOPE_REQUIRED",
        );
        const review = ok(await session.reviewShared(row.observation, "text"));
        assert.equal(new Set(review.affected).size, 20);
        assert.equal(await page.locator("section").count(), 20);
        ok(await session.confirmShared(review.id));
        checkOwner(
          ok(await session.mapping.resolve(row.observation, "text", "shared")),
          "row",
        );
        const missing = await pick(page, session, "aside");
        assert.equal(missing.jsx, null);
        refused(
          await session.mapping.resolve(
            missing.observation,
            "text",
            "instance",
          ),
          "UNMAPPED",
        );
        const card = await pick(page, session, "#b1");
        assert.equal(card.jsx.file, component);
        refused(
          await session.mapping.resolve(card.observation, "width", "instance"),
          "DYNAMIC_SOURCE",
        );
        refused(
          await session.mapping.resolve(card.observation, "width", "page"),
          "INVALID_INPUT",
        );
        refused(
          await session.mapping.resolve(card.observation, "width", "global"),
          "INVALID_INPUT",
        );
        const affected = ok(
          await session.reviewShared(card.observation, "text"),
        );
        assert.equal(affected.affected.length, 4);
        ok(await session.confirmShared(affected.id));
        checkOwner(
          ok(await session.mapping.resolve(card.observation, "text", "shared")),
          "card",
        );
        assert.equal(await page.locator("#latent").isVisible(), false);
        assert.equal(await page.locator("#latent").count(), 1);
        const override = await pick(page, session, "#b3");
        assert.equal(override.observation.computed.width, "300px");
        refused(
          await session.mapping.resolve(
            override.observation,
            "width",
            "instance",
          ),
          "AMBIGUOUS_SOURCE",
        );
        const other = await pick(page, session, "#other");
        assert.equal(other.jsx.file, "other.jsx");
        checkOwner(
          ok(
            await session.mapping.resolve(
              other.observation,
              "text",
              "instance",
            ),
          ),
          "other",
        );
        await session.detach();
      },
    );
    await t.test(
      "known scope gap #17: a shared layout mounts once on each route",
      async () => {
        for (const route of ["/billing/42", "/billing/99", "/reports"]) {
          await visit(route);
          const session = await attach();
          const { observation } = await pick(page, session, "header");
          const binding = ok(
            await session.mapping.resolve(observation, "text", "instance"),
          );
          checkOwner(binding, "layout");
          assert.deepEqual(binding.affected, [observation.target.instance]);
          assert.match(binding.impactSummary, /Other routes.*unknown/);
          await session.detach();
        }
      },
    );
    await t.test(
      "known refusals #13 and #15: unrelated sheet, module and inherited alias",
      async () => {
        for (const flags of ["", "?module", "?generated"]) {
          await visit("/billing/42" + flags);
          const session = await attach();
          const alias = await pick(page, session, "#alias");
          assert.deepEqual(
            await page.locator("#alias").evaluate((el) => {
              const css = getComputedStyle(el);
              return [
                css.getPropertyValue("--space"),
                css.getPropertyValue("--pad"),
                css.paddingLeft,
              ];
            }),
            ["28px", "12px", "12px"],
          );
          refused(
            await session.mapping.resolve(
              alias.observation,
              "padding",
              "instance",
            ),
            flags ? "UNSUPPORTED" : "DYNAMIC_SOURCE",
          );
          if (flags === "?module") {
            const mod = await pick(page, session, "#module");
            assert.equal(
              await page
                .locator("#module")
                .evaluate((el) => el.classList.length),
              2,
            );
            assert.equal(mod.observation.computed.padding, "6px");
            assert.equal(mod.observation.computed["border-radius"], "8px");
            refused(
              await session.mapping.resolve(
                mod.observation,
                "padding",
                "instance",
              ),
              "UNSUPPORTED",
            );
          }
          const probe = await pick(page, session, "#probe");
          const result = await session.mapping.resolve(
            probe.observation,
            "width",
            "instance",
          );
          if (flags) refused(result, "UNSUPPORTED");
          else checkOwner(ok(result), "wide");
          await session.detach();
        }
      },
    );
  });
  assert.deepEqual(errors, []);
  assert.deepEqual(await snapshot(fixture), pristine);
});

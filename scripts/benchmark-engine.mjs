// Pass a separate built baseline checkout. Never execute a user's project.
import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const baseline = process.argv[2];
if (!baseline || resolve(baseline) === process.cwd())
  throw Error("Pass a different built baseline checkout path");
async function load(folder) {
  const get = (p) => import(pathToFileURL(resolve(folder, p)));
  return {
    ...(await get("dist/sites.mjs")),
    ...(await get("runtime/visual.mjs")),
    ...(await get("src/engine/mapping/cascade.ts")),
    scope: {},
  };
}
const engines = [await load(baseline), await load(".")];
const root = await mkdtemp(join(tmpdir(), "quil-bench-"));
const hash = (x) => createHash("sha256").update(x).digest("hex");
async function measure(label, run) {
  const samples = [[], []];
  for (let i = 0; i < 26; i++) {
    const results = [];
    for (const k of i % 2 ? [0, 1] : [1, 0]) {
      const start = performance.now();
      results[k] = await run(engines[k], k, i);
      if (i >= 5) samples[k].push(performance.now() - start);
    }
    assert.deepEqual(results[0], results[1], label);
  }
  const [before, after] = samples.map((a) => a.sort((x, y) => x - y)[10]);
  console.log(
    JSON.stringify({
      label,
      before,
      after,
      speedup: before / after,
      unit: "ms",
      medianOf: 21,
    }),
  );
}
try {
  for (const n of [0, 100, 1000]) {
    const file = "Card.tsx",
      text = n
        ? "export function App(){return <main>\n" +
          Array.from(
            { length: n },
            (_, i) =>
              '<button className="btn" style={{padding: ' +
              i +
              "}}>Save " +
              i +
              "</button>\n",
          ).join("") +
          "</main>}"
        : await readFile("example/cards.tsx", "utf8");
    await writeFile(join(root, file), text);
    const source = { file, text, revision: hash(text) };
    const site = engines[0].marker(
      source,
      n ? text.lastIndexOf("<button") : text.indexOf("<section"),
    );
    await measure("JSX " + (n || "example"), async (e, k, i) => {
      const p = e.openSources(root, [file]);
      try {
        const r = await e.originalSites(p, file, n ? i % n : 0, e.scope);
        p.check();
        assert.ok(r.site);
        delete r.site.trace.build.generation;
        return r;
      } finally {
        p.close();
      }
    });
    await measure("Unchanged parent " + (n || "example"), (e) =>
      e.remapVisualSite({ ...source }, site, text, e.scope),
    );
  }
  for (const n of [100, 1000, 5000]) {
    const file = "main.css",
      text = Array.from(
        { length: n },
        (_, i) => ".btn" + i + " { width: " + i + "px; padding: 10px; }",
      ).join("\n");
    const styles = [{ file, text, revision: hash(text) }];
    const rules = Array.from({ length: n }, (_, i) => ({
      active: true,
      matches: [{ selector: ".btn" + i, ids: i === 0 ? ["a"] : [] }],
      accepted: ["width", "padding"],
      important: [],
      layer: null,
    }));
    const data = {
      sheets: [{ file, rules }],
      instance: "a",
      opaque: {},
      overrides: {},
      animated: {},
      parents: {},
      layers: [],
    };
    await measure("CSS " + n, (e, k) => {
      let winner;
      const result = e.cascade(data, "width", styles, {
        scope: e.scope,
        winner: (w) => (winner = w),
      });
      if (!k) {
        const w = e.rank(data, "width", styles).owner("a");
        winner = { conditions: w.conditions, layer: w.layer };
      }
      assert.ok(winner);
      return { result, winner };
    });
  }
} finally {
  await rm(root, { recursive: true, force: true });
}

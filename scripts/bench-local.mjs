import { randomUUID } from "node:crypto";
import { journal, rootKey } from "../runtime/recovery.mjs";
import { locate } from "../runtime/visual.mjs";
import { marker } from "../dist/sites.mjs";
import { createRegistry } from "../dist/project.cjs";
import { validateSource } from "../runtime/validation.mjs";
import { hash } from "../src/engine/project/disk.ts";
import { applySpans } from "../runtime/transform.mjs";
import { mkdtemp, writeFile, rm, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
// After npm run build, run node scripts/bench-local.mjs [file count].
const n = Number(process.argv[2] ?? 3000);
if (!Number.isInteger(n) || n < 1 || n > 10000)
  throw Error("Expected 1 to 10000 files");
console.log("files operation median_wall_ms median_cpu_ms peak_process_MiB");
const r = createRegistry(),
  dir = await realpath(await mkdtemp(join(tmpdir(), "bench-q-")));
const ok = (x) => {
  if (!x.ok) throw Error(JSON.stringify(x.error));
  return x.value;
};
const src = (i, rows = 12) =>
  'import React from "react";export function Card' +
  i +
  "({title}) {return <article style={{width:180,padding:16}}>" +
  Array.from(
    { length: rows },
    (_, j) =>
      '<div className="row' +
      j +
      '"><strong>{title}</strong><span>Value ' +
      j +
      "</span></div>",
  ).join("") +
  "</article>}";
const med = (a) => a.sort((a, b) => a - b)[a.length >> 1];
async function bench(key, fn, k = 3) {
  let w = [],
    c = [];
  for (let i = 0; i < k; i++) {
    let cpu = process.cpuUsage(),
      start = performance.now();
    await fn();
    w.push(performance.now() - start);
    let u = process.cpuUsage(cpu);
    c.push((u.user + u.system) / 1000);
  }
  console.log(
    n,
    key,
    med(w).toFixed(3),
    med(c).toFixed(3),
    Math.round(process.resourceUsage().maxRSS / 1024),
  );
}
try {
  await writeFile(
    join(dir, "package.json"),
    JSON.stringify({
      name: "bench",
      dependencies: { react: "*", vite: "*", "react-dom": "*" },
      scripts: { dev: "vite" },
      packageManager: "npm@11",
    }),
  );
  for (let i = 0; i < n; i++)
    await writeFile(join(dir, "Card" + i + ".jsx"), src(i));
  const [{ id }] = ok(await r.port.discover(ok(await r.grant(dir))));
  console.log("size", src(0).length);
  await bench(
    "first",
    async () => ok(await r.port.selectWorkspace(id, "npm")),
    1,
  );
  await bench("unchanged", async () => ok(await r.port.rescan(id)));
  let value = 200;
  await bench("1edit", async () => {
    await writeFile(
      join(dir, "Card0.jsx"),
      src(0).replace("180", "" + ++value),
    );
    ok(await r.port.rescan(id));
    if (r.diagnostics(id).parsed !== 1) throw Error("parser");
  });
  await bench("lease", () => r.lease(id), 11);
  for (let i of [12, 120, 1200]) {
    let before = src(0, i),
      after = before.replace("180", "204"),
      patch = {
        path: "Card0.jsx",
        before,
        after,
        revision: hash(before),
        afterRevision: hash(after),
        spans: [
          {
            start: before.indexOf("180"),
            end: before.indexOf("180") + 3,
            expected: "180",
            replacement: "204",
          },
        ],
      };
    const source = { file: "Card.jsx", revision: hash(before), text: before },
      site = marker(source, before.indexOf("<article"));
    locate(source, site);
    await bench("warmLocate" + before.length, () => locate(source, site), 11);
    await bench(
      "apply" + before.length,
      () => applySpans(before, patch.spans),
      35,
    );
    await bench("validate" + before.length, () => validateSource(patch), 31);
  }
  const root = dir,
    log = journal(root, join(root, "state"));
  for (let i = 0; i < 100; i++) {
    const change = randomUUID(),
      original = "a".repeat(65536),
      candidate = original + "b";
    const identity = { dev: "1", ino: "2", mode: 384, uid: 1, gid: 1 };
    const data = {
      version: 3,
      root: hash(root),
      workspace: rootKey(root),
      project: randomUUID(),
      file: randomUUID(),
      manifest: hash("m"),
      at: 1,
      path: "main.jsx",
      change,
      before: hash(original),
      after: hash(candidate),
      original,
      candidate,
      target: identity,
      stage: identity,
    };
    await writeFile(
      join(log.pending, "..", change + "-saved.json"),
      JSON.stringify({
        ...data,
        pid: process.pid,
        checksum: hash(JSON.stringify(data)),
      }),
      { mode: 0o600 },
    );
  }
  log.entries();
  await bench("warmHistory100", () => log.entries(), 9);
} finally {
  await r.shutdown();
  await rm(dir, { recursive: true, force: true });
}

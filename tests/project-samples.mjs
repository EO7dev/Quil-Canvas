import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { resolve, join } from "node:path";
import { createRegistry } from "../src/engine/project/registry.ts";
import { ok } from "./shared-preview.mjs";
import sources from "./fixtures/injected-projects.json" with { type: "json" };
const samples = [
  [
    0,
    "5b7b65ff4f2add4fa2562ca57298df69c79553044f3d703d995dd9de124bbf78",
    {
      "src/index.ts":
        "89e457aee7d7f3850795dac6978d986ecfdda4674df06e8be41588561a47406a",
      "src/components/card/index.ts":
        "5b01b4ca9607289f34f2a120ab067520664203b00671ede9e7d60b352f0ba5b2",
      "src/components/card/card.tsx":
        "2f9b22d31be4d2dfb3a55ec713bffcb93696589e082b6273631de100f57c3906",
    },
    "tailwindcss",
  ],
  [
    3,
    "65547d1e54fd3658efcf5cd1f90d0f717596bd8f3e73e32b6f0f75187423301c",
    sources[0],
    "react",
  ],
  [
    4,
    "29601334ea1dfca1f54dbd0def19f5f3139bad7b434ddfd0c047eb7a36274a26",
    sources[1],
    "styled-components",
  ],
];
for (const [n, manifest, files, library] of samples)
  test("M01.13 pinned application sources " + n, async () => {
    const root = resolve(process.env.QUIL_SAMPLES, String(n));
    const expected = { "package.json": manifest, ...files };
    async function unchanged() {
      for (const [name, hash] of Object.entries(expected))
        assert.equal(
          createHash("sha256")
            .update(await readFile(join(root, name)))
            .digest("hex"),
          hash,
          name,
        );
      return (await readdir(root, { recursive: true })).sort();
    }
    const before = await unchanged(),
      registry = createRegistry(),
      p = registry.port;
    const apps = ok(await p.discover(ok(await registry.grant(root))));
    assert.equal(apps.length, 1);
    const c = ok(await p.selectWorkspace(apps[0].id));
    assert.equal(c.framework, "react-vite");
    assert.ok(c.technologies.includes(library));
    assert.ok(c.missing.length);
    assert.ok(c.components.length);
    assert.equal(c.files, Object.keys(files).length);
    console.log({
      sample: n,
      files: c.files,
      components: c.components.length,
      states: c.states.length,
      motion: c.animations.length,
    });
    ok(await p.close(c.id));
    assert.deepEqual(await unchanged(), before);
  });

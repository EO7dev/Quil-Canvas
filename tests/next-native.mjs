import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  symlink,
  readFile,
  writeFile,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { inspectNative, nativePreview } from "../scripts/next-native.mjs";
import { nextConfiguration } from "../runtime/next-config.mjs";

for (const compiler of ["webpack", "turbopack"])
  test(
    "trusted native " + compiler + " plugin runs only after revision approval",
    { timeout: 135000 },
    async (t) => {
      const dir = await mkdtemp(join(tmpdir(), "quil-native-source-"));
      t.after(() => rm(dir, { recursive: true, force: true, maxRetries: 3 }));
      await symlink(
        resolve(process.env.QUIL_NEXT_MODULES),
        join(dir, "node_modules"),
        "junction",
      );
      await mkdir(join(dir, "pages"));
      const write = (name, s) => writeFile(join(dir, name), s);
      await write(
        "package.json",
        JSON.stringify({
          dependencies: { next: "16", react: "19", "react-dom": "19" },
          scripts: { dev: "next dev --" + compiler },
        }),
      );
      await write(
        "pages/index.jsx",
        "import v from '../sample.demo.js'; export default function Page(){return <main>{v}</main>}",
      );
      await write("sample.demo.js", "export default 'BEFORE_TRANSFORM'");
      await write(
        "loader.cjs",
        "module.exports=source=>source.replace('BEFORE_TRANSFORM','AFTER_TRANSFORM')",
      );
      const config =
        compiler === "webpack"
          ? 'module.exports={webpack(config){config.plugins.push({apply(c){c.options.module.rules.unshift({test:/demo[.]js$/,use:require.resolve("./loader.cjs")})}});return config}}'
          : 'module.exports={turbopack:{rules:{"*.demo.js":{loaders:[require.resolve("./loader.cjs")],as:"*.js"}}}}';
      await write("next.config.js", config);
      await write(".env.local", "QUIL_NATIVE_CANARY=private");
      const before = inspectNative(dir);
      assert.equal(before.files.has(".env.local"), false);
      assert.throws(
        () => nextConfiguration(dir),
        (e) => e.code === "NEXT_CONFIG_UNSUPPORTED",
      );
      await assert.rejects(nativePreview(dir), /Review/);
      await write("next.config.js", config + "\n");
      await assert.rejects(nativePreview(dir, before.approval), /Review/);
      const link = await nativePreview(dir, inspectNative(dir).approval);
      try {
        const response = await fetch(link.address, {
          signal: AbortSignal.timeout(55000),
        });
        const html = await response.text();
        assert.equal(response.status, 200, html.slice(0, 200));
        assert.ok(html.includes("AFTER_TRANSFORM"));
        assert.ok(!html.includes("data-quil-site"));
        assert.equal(
          await readFile(join(dir, "sample.demo.js"), "utf8"),
          "export default 'BEFORE_TRANSFORM'",
        );
      } finally {
        await link.close();
      }
      await assert.rejects(
        fetch(link.address, { signal: AbortSignal.timeout(2500) }),
      );
    },
  );

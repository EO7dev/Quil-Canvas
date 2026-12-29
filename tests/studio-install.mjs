import { execFileSync, spawn } from "node:child_process";
import {
  mkdtempSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  readdirSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import test from "node:test";
test(
  "CLI launches lockless isolated session, cancellation, approval and npm script suppression",
  { timeout: 90000 },
  async (t) => {
    const tmp = mkdtempSync(join(tmpdir(), "quil-install-"));
    const root = join(tmp, "project");
    mkdirSync(root);
    mkdirSync(join(root, "lib"));
    const manifest = {
      name: "demo",
      version: "1.0.0",
      scripts: { dev: "vite", postinstall: 'node -e "process.exit(8)"' },
      dependencies: { local: "file:./lib" },
    };
    writeFileSync(join(root, "package.json"), JSON.stringify(manifest));
    writeFileSync(
      join(root, "lib/package.json"),
      JSON.stringify({ name: "local", version: "1.0.0" }),
    );
    const git = (...a) =>
      execFileSync("git", a, { cwd: root, encoding: "utf8" });
    git("init", "-q");
    git("add", ".");
    git(
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "-qm",
      "test",
    );
    const child = spawn(
      process.execPath,
      [resolve("scripts/studio.mjs"), root, "--no-open"],
      {
        env: {
          ...process.env,
          HOME: tmp,
          USERPROFILE: tmp,
          npm_config_offline: "true",
        },
        stdio: ["ignore", "pipe", "inherit"],
      },
    );
    const exit = once(child, "exit");
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    });
    t.after(async () => {
      await browser.close();
      child.kill();
      await exit;
      rmSync(tmp, { recursive: true, force: true });
    });
    const lines = createInterface({ input: child.stdout });
    const url = await Promise.race([
      once(lines, "line").then(([url]) => url),
      exit.then(() => {
        throw Error("startup failed");
      }),
    ]);
    const page = await browser.newPage();
    page.setDefaultTimeout(20000);
    await page.goto(url);
    const btn = (name) => page.getByRole("button", { name, exact: true });
    await btn("Open project").click();
    const tree = join(
      tmp,
      readdirSync(tmp).find(
        (n) => n.startsWith(".quil-") && n !== ".quil-connect",
      ),
    );
    page.once("dialog", (d) => d.dismiss());
    await btn("Install dependencies").click();
    assert(!existsSync(join(tree, "package-lock.json")));
    // A manager change after pairing must block installation and allow a retry.
    writeFileSync(join(tree, "yarn.lock"), "");
    page.once("dialog", (d) => d.accept());
    await btn("Install dependencies").click();
    await page.getByText(/Dependency setup failed/).waitFor();
    assert(!existsSync(join(tree, "node_modules")));
    rmSync(join(tree, "yarn.lock"));
    await btn("Inspect workspace").click();
    await btn("Applications").click();
    page.once("dialog", (d) => d.accept());
    await btn("Install dependencies").click();
    await btn("Inspect npm").waitFor();
    assert(!(await btn("Install dependencies").count()));
    assert(existsSync(join(tree, "node_modules/local/package.json")));
    assert(existsSync(join(tree, "package-lock.json")));
    assert(!existsSync(join(root, "package-lock.json")));
    assert(!existsSync(join(root, "node_modules")));
    assert.equal(git("status", "--porcelain"), "");
  },
);

import { symlinkSync } from "node:fs";
import { launch, verify } from "../scripts/agent-preview.mjs";
import { snapshot, visualReview } from "../scripts/visual-review.mjs";

test(
  "two independent drafts and a visual comparison use hoisted modules and an inherited config",
  { timeout: 100000 },
  async (t) => {
    const tree = mkdtempSync(join(tmpdir(), "quil-mono-")),
      root = join(tree, "frontend");
    mkdirSync(root);
    t.after(() => rmSync(tree, { recursive: true, force: true }));
    writeFileSync(
      join(tree, "package.json"),
      JSON.stringify({ private: true, workspaces: ["frontend"] }),
    );
    writeFileSync(join(tree, "package-lock.json"), "{}");
    writeFileSync(
      join(tree, "tsconfig.base.json"),
      '{"compilerOptions":{"jsx":"react-jsx"}}',
    );
    writeFileSync(
      join(root, "tsconfig.json"),
      '{"extends":"../tsconfig.base.json"}',
    );
    writeFileSync(
      join(root, "package.json"),
      JSON.stringify({
        name: "frontend",
        scripts: { dev: "vite" },
        dependencies: { react: "*", "react-dom": "*", vite: "*" },
      }),
    );
    writeFileSync(
      join(root, "index.html"),
      '<div id="root"></div><script type="module" src="/main.tsx"></script>',
    );
    const main = join(root, "main.tsx");
    const source =
      'import React from "react";import {createRoot} from "react-dom/client";createRoot(document.getElementById("root")).render(<h1>Original</h1>)';
    writeFileSync(main, source);
    const git = (...args) =>
      execFileSync("git", args, { cwd: tree, encoding: "utf8" }).trim();
    git("init", "-q");
    git("add", ".");
    git(
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "-qm",
      "base",
    );
    symlinkSync(
      resolve(process.env.QUIL_VITE_MODULES || "node_modules"),
      join(tree, "node_modules"),
      "junction",
    );
    const files = snapshot(root);
    const drafts = [];
    try {
      for (const title of ["First", "Second"]) {
        files.set("main.tsx", Buffer.from(source.replace("Original", title)));
        const draft = await launch(
          root,
          files,
          "http://127.0.0.1:4200",
          false,
          tree,
        );
        drafts.push(draft);
        const result = await verify(
          draft.url,
          {
            route: "/",
            states: [
              {
                label: title,
                route: "/",
                expect: 'h1:has-text("' + title + '")',
              },
            ],
          },
          390,
        );
        assert.match(result.report, new RegExp(title + " ✓"));
      }
      assert.notEqual(drafts[0].url, drafts[1].url);
      assert.equal(snapshot(root).get("main.tsx").toString(), source);
    } finally {
      for (const draft of drafts) {
        await draft.close();
        rmSync(draft.base, { recursive: true, force: true });
      }
    }
    const compare = visualReview(root, {
      tree,
      base: git("rev-parse", "HEAD"),
      name: "test",
    });
    writeFileSync(main, source.replace("Original", "Reviewed"));
    const pair = await compare(
      JSON.stringify({ route: "/", width: 390, id: "" }),
      [],
    );
    assert.ok(pair.before && pair.after, pair.error);
    assert.notEqual(pair.before, pair.after);
  },
);

import { startLocal } from "../runtime/local.mjs";
test("setup is local-only, rejects wrong mode, concurrent requests and replays", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "quil-setup-auth-"));
  writeFileSync(join(root, "package.json"), "{}");
  const started = Promise.withResolvers(),
    release = Promise.withResolvers();
  let calls = 0;
  const review = {
    setup: {
      mode: "ci",
      run: async () => {
        calls++;
        started.resolve();
        await release.promise;
      },
    },
  };
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const studio of ["https://studio.example", undefined]) {
    const runtime = await startLocal(root, { review, studio });
    try {
      const url = new URL(runtime.url);
      const [port, secret] = url.hash.slice(6).split(".");
      const send = (key, tuple, version = "0.12") =>
        fetch("http://127.0.0.1:" + port + "/rpc", {
          method: "POST",
          headers: {
            origin: url.origin,
            authorization: "Bearer " + key,
            "x-quil-version": version,
            "content-type": "application/json",
          },
          body: JSON.stringify(tuple),
        });
      const pair = await (await send(secret, ["pair"])).json(),
        tuple = ["install", "ci"];
      assert.equal(pair.installMode, studio ? undefined : "ci");
      assert.equal((await send(secret, tuple)).status, 401);
      if (studio) {
        assert.equal((await send(pair.token, tuple)).status, 403);
        continue;
      }
      assert.equal((await send(pair.token, tuple, "0.11")).status, 403);
      assert.equal(
        (await send(pair.token, ["install", "install"])).status,
        403,
      );
      assert.equal(
        (await send(pair.token, [...tuple, "unexpected"])).status,
        403,
      );
      assert.equal(calls, 0);
      const first = send(pair.token, tuple);
      await started.promise;
      assert.equal((await send(pair.token, tuple)).status, 403);
      release.resolve();
      assert.equal((await first).status, 200);
      assert.equal((await send(pair.token, tuple)).status, 403);
      assert.equal(calls, 1);
    } finally {
      release.resolve();
      await runtime.stop();
    }
  }
});

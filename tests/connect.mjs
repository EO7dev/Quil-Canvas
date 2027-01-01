import test from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import {
  mkdtemp,
  writeFile,
  readFile,
  rm,
  readdir,
  mkdir,
  rename,
  unlink,
  symlink,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { createConnection } from "node:net";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { options, inspect, version } from "../connector/project.mjs";
import { startLocal } from "../runtime/local.mjs";

const tar = resolve("dist/quil-connect-" + version + ".tgz");
const npm = process.env.npm_execpath;
async function setup(t) {
  const home = await mkdtemp(join(tmpdir(), "quil connect "));
  t.after(() => rm(home, { recursive: true, force: true, maxRetries: 4 }));
  const cwd = join(home, "my app");
  await mkdir(cwd);
  const env = {
    ...process.env,
    HOME: home,
    USERPROFILE: home,
    npm_config_cache: join(home, "cache"),
    npm_config_offline: "true",
  };
  const write = (file, data) => writeFile(join(cwd, file), data);
  await write(
    "package.json",
    JSON.stringify({
      name: "sample",
      packageManager: "npm@11",
      scripts: { dev: "vite", postinstall: "exit 99" },
      dependencies: { react: "*", vite: "*", "react-dom": "*" },
    }),
  );
  await write(
    "index.html",
    '<div id="root"></div><script type="module" src="/main.jsx"></script>',
  );
  await write(
    "main.jsx",
    "export default function App(){return <article>Hello</article>}",
  );
  const install = () => {
    const args = [
      "install",
      "--offline",
      "--ignore-scripts",
      "--no-fund",
      "--no-audit",
      "--prefix",
      join(home, "install"),
      tar,
    ];
    execFileSync(npm ? process.execPath : "npm", npm ? [npm, ...args] : args, {
      env,
      cwd,
      timeout: 30000,
    });
  };
  return {
    home,
    cwd,
    env,
    write,
    install,
    bin: join(home, "install/node_modules/@quil/connect/runtime/cli.mjs"),
  };
}
async function start(t, f, ...args) {
  const child = spawn(process.execPath, [f.bin, "--no-open", ...args], {
    cwd: f.cwd,
    env: f.env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  const errors = [];
  child.stderr.on("data", (b) => errors.push(b.toString()));
  const exit = once(child, "exit");
  const stop = async () => {
    if (child.exitCode === null && !child.signalCode) child.kill("SIGTERM");
    return (await exit)[0];
  };
  t.after(stop);
  const lines = createInterface({ input: child.stdout });
  const raw = await Promise.race([
    once(lines, "line").then(([s]) => s),
    exit.then(() => {
      throw Error(errors.join(""));
    }),
  ]);
  const { origin, hash } = new URL(raw);
  const [, port, secret] = /^#quil=(\d+)\.([a-f0-9]{64})&connect=1$/.exec(hash);
  const rpc = (args, key = secret, caller = origin, wire = "0.12") =>
    fetch("http://127.0.0.1:" + port + "/rpc", {
      method: "POST",
      headers: {
        Origin: caller,
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        "X-Quil-Version": wire,
      },
      body: JSON.stringify(args),
    });
  return { origin, secret, stop, rpc, errors };
}
const pair = ["pair", "connect-v1"];
async function open(s) {
  const paired = await (await s.rpc(pair)).json();
  assert.deepEqual(paired.connector, { protocol: "connect-v1", version });
  assert.equal(paired.components, s.origin.startsWith("https:") ? undefined : "components-v1");
  if (s.origin.startsWith("https:"))
    assert.equal((await s.rpc(["components","stale","{}"], paired.token)).status,403);
  const call = async (args) => {
    const res = await s.rpc(args, paired.token);
    assert.equal(res.status, 200);
    return res.json();
  };
  const chosen = await call(["choose"]);
  assert.equal(chosen.ok, true, JSON.stringify(chosen.error));
  const id = chosen.value[0].id;
  const selected = await call(["select", id, "npm"]);
  assert.ok(selected.ok, JSON.stringify(selected.error));
  return { call, id };
}

test("C01–03 malformed flags, unsafe folders, ambiguous dependencies and no implicit setup", async (t) => {
  const f = await setup(t);
  for (const args of [
    ["--studio=http://example.org"],
    ["--studio=https://a.test/path"],
    ["--studio=https://u@a.test"],
    ["--mcp", "--claude"],
    ["--bad"],
    ["a", "b"],
    ["--local", "--studio=https://example.org"],
  ])
    assert.throws(() => options(args));
  await f.write("yarn.lock", "");
  await f.write("package-lock.json", "{}");
  const r = await inspect(f.cwd);
  assert.match(r.report, /React\/Vite.*ambiguous.*absent/);
  assert.match(r.prompt, /Ask before/);
  await f.write("package.json", "{}oops");
  await assert.rejects(inspect(f.cwd));
  await assert.rejects(inspect(join(f.cwd, "missing")));
  if (process.platform !== "win32") {
    await unlink(join(f.cwd, "package.json"));
    await symlink("package-lock.json", join(f.cwd, "package.json"));
    await assert.rejects(inspect(f.cwd));
  }
});
test(
  "C01 C02 C06 packed hosted mode pins origin, wire and root and notices external edits",
  { timeout: 45000 },
  async (t) => {
    const f = await setup(t);
    f.install();
    const host = "https://studio.example";
    const s = await start(t, f, "--studio=" + host);
    assert.equal(s.origin, host);
    for (const [args, key, caller, wire, status] of [
      [pair, s.secret, "https://other.example", "0.12", 403],
      [pair, "wrong", host, "0.12", 401],
      [pair, s.secret, host, "0.11", 400],
      [["pair"], s.secret, host, "0.12", 401],
      [["pair", "connect-v2"], s.secret, host, "0.12", 401],
    ])
      assert.equal((await s.rpc(args, key, caller, wire)).status, status);
    const { call, id } = await open(s);
    assert.equal((await s.rpc(pair)).status, 401);
    await assert.rejects(start(t, f), /already claimed/);
    for (const mutate of [
      () => f.write("main.jsx", "export default ()=><div/>"),
      () => f.write("Added.jsx", "export default ()=><p/>"),
      () => unlink(join(f.cwd, "Added.jsx")),
    ]) {
      const before = (await call(["changes"])).cursor;
      await mutate();
      let next;
      for (let i = 0; i < 60; i++) {
        await delay(50);
        next = await call(["changes"]);
        if (next.cursor > before) break;
      }
      assert.ok(next.cursor > before);
      assert.equal(next.project, id);
      assert.ok((await call(["rescan", id])).ok);
    }
    if (process.platform !== "win32") {
      await rename(f.cwd, f.cwd + " old");
      await mkdir(f.cwd);
      assert.equal((await call(["choose"])).ok, false);
    }
    assert.equal(await s.stop(), 0);
  },
);
test(
  "C04 C05 packaged stdio relay shares the studio, never exposes writes and disconnect leaves it running",
  { timeout: 45000 },
  async (t) => {
    const f = await setup(t);
    f.install();
    const s = await start(t, f, "--mcp");
    const { call } = await open(s);
    const config = JSON.parse(
      /MCP stdio configuration: (.+)/.exec(s.errors.join(""))[1],
    );
    assert.ok(!JSON.stringify(config).includes(s.secret));
    const record = JSON.parse(await readFile(config.args[1], "utf8"));
    const unauth = createConnection({ host: "127.0.0.1", port: record.port });
    const ended = once(unauth, "close");
    unauth.write(Buffer.alloc(32));
    const [challenge] = await once(unauth, "data");
    assert.equal(challenge.length, 64);
    unauth.write(Buffer.alloc(32));
    await ended;
    const client = new Client({ name: "connect-test", version: "1" });
    t.after(() => client.close());
    await client.connect(new StdioClientTransport(config));
    const names = (await client.listTools()).tools.map((x) => x.name);
    assert.ok(names.includes("quil.propose_draft"));
    assert.ok(
      !names.some((x) => /begin_change|submit_patch|hybrid_apply/.test(x)),
    );
    const before = await client.callTool({
      name: "quil.get_context",
      arguments: {},
    });
    assert.ok(before.isError);
    const result = await client.callTool({
      name: "quil.connect",
      arguments: {},
    });
    assert.ok(!result.isError, result.content[0].text);
    assert.equal(JSON.parse(result.content[0].text).root, f.cwd);
    await client.close();
    assert.equal((await call(["changes"])).preview, null);
    assert.equal(await s.stop(), 0);
    assert.throws(() =>
      execFileSync(config.command, config.args, {
        timeout: 5000,
        stdio: "pipe",
      }),
    );
    f.env.PATH = ""; // Never execute a user-installed agent in this negative case.
    const again = await start(t, f, "--claude");
    assert.match(again.errors.join(""), /registration could not be confirmed/);
    await open(again);
    assert.notEqual(
      JSON.parse(await readFile(config.args[1], "utf8")).key,
      record.key,
    );
    assert.equal(await again.stop(), 0);
  },
);
test(
  "C07 C08 clean offline install, doctor and package boundaries",
  { timeout: 45000 },
  async (t) => {
    const f = await setup(t);
    f.install();
    const manifest = JSON.parse(
      await readFile(resolve(f.bin, "../../package.json"), "utf8"),
    );
    assert.equal(manifest.version, version);
    assert.equal(manifest.scripts, undefined);
    assert.equal(manifest.dependencies, undefined);
    const run = (args) =>
      execFileSync(process.execPath, [f.bin, ...args], {
        cwd: f.cwd,
        env: f.env,
        stdio: "pipe",
        timeout: 5000,
      })
        .toString()
        .trim();
    assert.equal(run(["--version"]), version);
    const args = [
      "exec",
      "--offline",
      "--yes",
      "--ignore-scripts",
      "--package=" + tar,
      "--",
      "quil-connect",
      "--version",
    ];
    const npx = execFileSync(
      npm ? process.execPath : "npm",
      npm ? [npm, ...args] : args,
      { cwd: f.cwd, env: f.env, timeout: 20000 },
    );
    assert.equal(npx.toString().trim(), version);
    assert.equal(run(["--doctor"]), "");
    assert.ok(!(await readdir(f.home)).includes(".quil-connect"));
    assert.ok(!(await readdir(f.cwd)).includes("node_modules"));
  },
);

test("C08 update lookup is advisory only, rejects malformed responses and never proposes a downgrade", async () => {
  const { checkVersion } = await import("../connector/versions.mjs");
  const check = (v, name = "@quil/connect") =>
    checkVersion(async (url, opts) => {
      assert.equal(opts.redirect, "error");
      assert.equal(url, "https://registry.npmjs.org/@quil%2fconnect/latest");
      return new Response(JSON.stringify({ name, version: v }));
    });
  assert.match(await check(version), /Current/);
  assert.match(await check("1.0.1"), /Stop the previous session/);
  assert.match(await check("0.9.0"), /behind/);
  assert.match(await check("2.0.0"), /Major/);
  await assert.rejects(check("1.0.1", "wrong"), /UPDATE/);
  await assert.rejects(check("1.0.1; exit"), /UPDATE/);
  await assert.rejects(
    checkVersion(async () => new Response("x".repeat(65537))),
    /UPDATE/,
  );
  await assert.rejects(
    checkVersion(async () => {
      throw Error();
    }),
    /UPDATE/,
  );
});

test("C02 idle connector expires and withdraws its private link", async (t) => {
  const f = await setup(t);
  let time = 0;
  const closed = Promise.withResolvers();
  const runtime = await startLocal(f.cwd, {
    now: () => time,
    connector: { version, closed: closed.resolve },
  });
  t.after(() => runtime.stop());
  const { origin, hash } = new URL(runtime.url);
  time = 301000;
  const response = await fetch(origin + "/rpc", {
    method: "POST",
    headers: {
      Origin: origin,
      Authorization: "Bearer " + hash.split(".")[1].split("&")[0],
      "Content-Type": "application/json",
      "X-Quil-Version": "0.12",
    },
    body: JSON.stringify(pair),
  });
  assert.equal(response.status, 401);
  await closed.promise;
});

test(
  "C04 Claude registration stub receives only local scope, trusted paths and no session secret",
  { skip: process.platform === "win32", timeout: 30000 },
  async (t) => {
    const f = await setup(t);
    f.install();
    const bin = join(f.home, "commands");
    await mkdir(bin);
    await writeFile(
      join(bin, "claude"),
      '#!/bin/sh\nprintf "%s\\n" "$@" > "$HOME/args"\n',
      { mode: 0o700 },
    );
    f.env.PATH = bin;
    const s = await start(t, f, "--claude");
    const args = (await readFile(join(f.home, "args"), "utf8"))
      .trim()
      .split("\n");
    assert.deepEqual(args.slice(0, 8), [
      "mcp",
      "add",
      "--transport",
      "stdio",
      "--scope",
      "local",
      "quil",
      "--",
    ]);
    assert.equal(args[8], process.execPath);
    assert.equal(args.length, 11);
    assert.ok(!args.join("").includes(s.secret));
    assert.ok(
      !args.join("").includes(JSON.parse(await readFile(args[10], "utf8")).key),
    );
    assert.ok(!(await readdir(f.cwd)).includes(".mcp.json"));
    assert.equal(await s.stop(), 0);
  },
);

test("Studio and connector carry both variable font licenses", async () => {
  const notices = await readFile("dist/connect/THIRD-PARTY.txt", "utf8");
  const html = await readFile("dist/index.html", "utf8");
  // The script also contains a separate sample iframe that owns its font stack.
  const styles = html.match(/<style>([\s\S]*?)<\/style>/)?.[1];
  assert.ok(styles);
  for (const face of ["next", "mono"]) {
    const name = "@fontsource-variable/atkinson-hyperlegible-" + face;
    const license = await readFile("node_modules/" + name + "/LICENSE", "utf8");
    assert.ok(notices.includes(name + "\n" + license), name);
    assert.ok(styles.includes(license), name);
    const font = await readFile(
      `node_modules/${name}/files/atkinson-hyperlegible-${face}-latin-wght-normal.woff2`,
    );
    assert.ok(
      styles.includes("data:font/woff2;base64," + font.toString("base64")),
      name,
    );
  }
  assert.doesNotMatch(notices, /@fontsource\/inter\b/);
  assert.doesNotMatch(styles, /font-family:\s*["']?Inter\b/i);
});

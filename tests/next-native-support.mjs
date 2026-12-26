// Independent Next server for the acceptance fixtures only. It runs the
// untouched authored project, not Quil's instrumented mirror. No user code
// or external dependencies are fetched and no installation scripts are run.
import { createServer } from "node:net";
import { spawn, execFile } from "node:child_process";
import { once } from "node:events";
import { promisify } from "node:util";
import { realpath, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import assert from "node:assert/strict";
const exec = promisify(execFile);

export async function nativeNext(t, root, bundler, {copyDependencies=false}={}) {
  assert.ok(["webpack", "turbopack"].includes(bundler));
  // Turbopack's hermetic root does not follow the fixture's dependency-tree
  // symlink outside its root. Test-only hardlinked files are read-only inputs;
  // this is not the production preview's dependency staging strategy.
  const modules = await realpath(join(root, "node_modules"));
  if (bundler === "turbopack") {
    await rm(join(root, "node_modules"), { force: true });
    const sameDevice=(await stat(modules)).dev===(await stat(root)).dev;
    // Hosted runners may place /tmp and the checkout on different volumes.
    // In that case use a real/reflinked copy rather than a failing hard link.
    await exec("cp", [...(sameDevice&&!copyDependencies?["-al"]:["-a","--reflink=auto"]), modules, join(root, "node_modules")]);
  }
  const listener = createServer();
  await new Promise((resolve, reject) => listener.once("error", reject).listen(0, "127.0.0.1", resolve));
  const port = listener.address().port;
  await new Promise((resolve, reject) => listener.close(e => e ? reject(e) : resolve()));
  const origin = "http://127.0.0.1:" + port;
  const child = spawn(process.execPath, [
    join(modules, "next/dist/bin/next"),
    "dev", "--" + bundler, "--hostname", "127.0.0.1", "--port", String(port),
  ], {
    cwd: root, detached: process.platform !== "win32",
    env: { ...process.env, NEXT_TELEMETRY_DISABLED:"1", NODE_ENV:"development", NODE_OPTIONS:"" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "", failure, stopped;
  child.once("error", error => { failure = error; });
  for (const pipe of [child.stdout, child.stderr]) pipe.on("data", data => {
    log = (log + data.toString()).slice(-64000);
  });
  const alive = () => child.pid && child.exitCode === null && child.signalCode === null;
  const signal = (name) => {
    if (!alive()) return;
    try {
      if (process.platform === "win32") child.kill(name);
      else process.kill(-child.pid, name);
    } catch (error) { if (error.code !== "ESRCH") throw error; }
  };
  async function stop() {
    if (stopped) return stopped;
    stopped = (async () => {
      if (!alive()) return;
      const exited = once(child, "exit");
      signal("SIGTERM");
      await Promise.race([exited, new Promise(resolve => setTimeout(resolve, 3000).unref())]);
      if (alive()) { signal("SIGKILL"); await exited; }
    })();
    return stopped;
  }
  t.after(stop);
  try {
    const deadline = Date.now() + 30000;
    while (!log.includes("Ready")) {
      assert.ok(!failure && alive() && Date.now() < deadline, String(failure ?? log));
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.match(log, bundler === "turbopack" ? /Turbopack/i : /Webpack/i);
    // Warm the real route before starting the studio, so framework-generated
    // metadata cannot race selection. A compiler failure is never accepted.
    const res = await fetch(origin, { signal: AbortSignal.timeout(60000) });
    assert.equal(res.status, 200, log);
    const html = await res.text();
    assert.ok(!html.includes('data-quil-site="'), "native project must not be instrumented");
    return { origin, stop, log: () => log };
  } catch (error) { await stop(); throw error; }
}

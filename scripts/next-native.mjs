// Explicit local entry point only. No Studio credentials or editing bridge.
import { snapshot, digest } from "./visual-review.mjs";
import { mirrorTurboDependencies } from "../runtime/next-turbo.mjs";
import { nextDriver } from "../runtime/next.mjs";
import {
  mkdtempSync,
  realpathSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fork } from "node:child_process";
import { once } from "node:events";
import { pathToFileURL } from "node:url";

export function inspectNative(folder) {
  const root = realpathSync(folder),
    files = snapshot(root);
  const pkg = JSON.parse(files.get("package.json"));
  const plan = nextDriver.plan(pkg.scripts?.dev ?? "");
  if (!plan || pkg.scripts.predev || pkg.scripts.postdev)
    throw Error("Select an app with a standard Next development command.");
  const installed = join(root, "node_modules");
  const manifest = readFileSync(join(installed, "next/package.json"));
  const meta = JSON.parse(manifest);
  if (meta.name !== "next" || !/^16\./.test(meta.version))
    throw Error("Install Next 16 first.");
  const approval = digest(
    new Map([...files, ["node_modules/next/package.json", manifest]]),
  );
  return { root, files, approval, installed, compiler: plan.bundler };
}

export async function nativePreview(folder, approval) {
  const reviewed = inspectNative(folder);
  if (!approval || approval !== reviewed.approval)
    throw Error("Review the current native preview first.");
  const dir = mkdtempSync(join(tmpdir(), "quil-native-"));
  let child, closing;
  const close = () =>
    (closing ??= (async () => {
      try {
        if (
          child?.pid &&
          child.exitCode === null &&
          child.signalCode === null
        ) {
          const done = once(child, "exit");
          const signal = (sig) => {
            try {
              if (process.platform === "win32") child.kill(sig);
              else process.kill(-child.pid, sig);
            } catch (e) {
              if (e.code !== "ESRCH") throw e;
            }
          };
          signal("SIGTERM");
          const timer = setTimeout(() => signal("SIGKILL"), 3500);
          try {
            await done;
          } finally {
            clearTimeout(timer);
          }
        }
      } finally {
        rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
      }
    })());
  try {
    for (const [name, bytes] of reviewed.files) {
      const target = join(dir, name);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, bytes, { flag: "wx" });
    }
    mirrorTurboDependencies(reviewed.installed, join(dir, "node_modules"));
    const env = nextDriver.environment({ options: {} });
    Object.assign(env, {
      HOME: dir,
      USERPROFILE: dir,
      NODE_ENV: "development",
      NEXT_TELEMETRY_DISABLED: "1",
    });
    child = fork(
      new URL("./next-native-worker.mjs", import.meta.url),
      [reviewed.compiler],
      {
        cwd: dir,
        detached: process.platform !== "win32",
        env,
        execArgv: [],
        stdio: ["ignore", "ignore", "ignore", "ipc"],
      },
    );
    const finished = once(child, "exit");
    const address = await new Promise((resolve, reject) => {
      const fail = () =>
        reject(
          Error(
            "Native compiler did not start. Check the configuration and installed dependencies.",
          ),
        );
      const timer = setTimeout(fail, 45000);
      child.once("error", fail);
      child.once("exit", () => {
        clearTimeout(timer);
        fail();
      });
      child.once("message", (port) => {
        clearTimeout(timer);
        if (!Number.isInteger(port) || port < 1024 || port > 65535)
          return fail();
        resolve("http://127.0.0.1:" + port);
      });
    });
    return { address, close, finished };
  } catch (e) {
    await close();
    throw e;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const [, , folder, flag, digestValue, ...extra] = process.argv;
  if (
    !folder ||
    extra.length ||
    (flag !== undefined && flag !== "--trust-config")
  )
    throw Error(
      "Pass the project folder and optional --trust-config approval.",
    );
  const info = inspectNative(folder);
  console.log(
    "Preview only ·",
    info.root,
    info.compiler,
    "· trusted application code runs with your host permissions.",
  );
  if (!flag)
    console.log(
      "To approve this source revision and its installed dependencies, repeat with --trust-config",
      info.approval,
    );
  else {
    const abort = new AbortController();
    for (const signal of ["SIGINT", "SIGTERM"])
      process.once(signal, () => abort.abort());
    const session = await nativePreview(folder, digestValue);
    try {
      if (!abort.signal.aborted) {
        console.log(session.address);
        await Promise.race([session.finished, once(abort.signal, "abort")]);
      }
    } finally {
      await session.close();
    }
  }
}

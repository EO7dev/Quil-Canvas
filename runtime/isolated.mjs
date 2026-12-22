import { execFileSync } from "node:child_process";
import { mkdtemp, writeFile, mkdir, rm, open } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { authorize, source } from "../src/engine/project/disk.ts";
import { reject } from "./coordination.mjs";

// A separate offline worker. Never classify the agent that started MCP as confined.
export async function isolatedChange(coordinator, path, argv, approve) {
  const lease = coordinator.lease();
  if (
    process.platform !== "linux" ||
    process.arch !== "x64" ||
    /^\/usr(?:\/|$)/.test(lease.root) ||
    !argv.length
  )
    reject("ISOLATION_UNAVAILABLE");
  const root = await authorize(lease.root),
    revision = lease.resolve(path).revision;
  const { change } = coordinator.begin(path, revision);
  const base = await mkdtemp("/tmp/quil-worker-"),
    copy = join(base, "source");
  try {
    await mkdir(copy);
    const pinned = await authorize(copy);
    let bytes = 0;
    for (const name of lease.authored) {
      const data = await source(root, name);
      if (data.revision !== lease.resolve(name).revision)
        reject("STALE_REVISION");
      if ((bytes += Buffer.byteLength(data.text)) > 33554432)
        reject("WORKER_LIMIT");
      const dest = join(copy, name);
      await mkdir(dirname(dest), { recursive: true });
      await writeFile(dest, data.text, { flag: "wx", mode: 0o600 });
    }
    const filter = join(base, "offline");
    await writeFile(
      filter,
      execFileSync(
        "/usr/bin/python3",
        ["-I", fileURLToPath(new URL("./offline-filter.py", import.meta.url))],
        { env: {} },
      ),
      { flag: "wx" },
    );
    const fd = await open(filter);
    try {
      const args = [
        "--unshare-user",
        "--disable-userns",
        "--unshare-pid",
        "--unshare-ipc",
        "--unshare-uts",
        "--new-session",
        "--die-with-parent",
        "--clearenv",
        "--ro-bind",
        "/usr",
        "/usr",
        "--symlink",
        "usr/bin",
        "/bin",
        "--symlink",
        "usr/lib",
        "/lib",
        "--symlink",
        "usr/lib64",
        "/lib64",
        "--tmpfs",
        "/tmp",
        "--dev",
        "/dev",
        "--proc",
        "/proc",
        "--bind",
        copy,
        "/work",
        "--chdir",
        "/work",
        "--setenv",
        "HOME",
        "/tmp",
        "--setenv",
        "PATH",
        "/usr/bin",
        "--seccomp",
        "3",
        "--",
        "/bin/sh",
        "-ec",
        '[ ! -e "$1" ] && [ ! -w /usr ] || exit 77; shift; exec "$@"',
        "probe",
        lease.root,
        ...argv,
      ];
      execFileSync("/usr/bin/bwrap", args, {
        env: {},
        cwd: base,
        stdio: ["ignore", "ignore", "pipe", fd.fd],
        timeout: 60000,
        killSignal: "SIGKILL",
        maxBuffer: 65536,
      });
    } catch {
      reject("WORKER_OR_ISOLATION_FAILED");
    } finally {
      await fd.close();
    }
    const candidate = await source(pinned, path);
    if (candidate.revision === revision) reject("NO_CHANGE");
    if (Buffer.byteLength(candidate.text) > 524288) reject("INVALID_PATCH");
    if (
      (await approve({
        path,
        before: (await source(root, path)).text,
        after: candidate.text,
      })) !== true
    )
      reject("CANCELLED");
    return await coordinator.submit(change, candidate.text);
  } finally {
    coordinator.cancel(change);
    await rm(base, { recursive: true, force: true });
  }
}

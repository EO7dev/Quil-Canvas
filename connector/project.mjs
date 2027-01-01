import { readFile, lstat, access, mkdir, open, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { join, parse, resolve, sep } from "node:path";
import { authorize, checkRoot, hash } from "../src/engine/project/disk.ts";

export const version = "1.0.0";
export function options(argv) {
  let folder, studio;
  const flags = new Set();
  for (const arg of argv) {
    if (arg.startsWith("--studio=")) {
      if (studio) throw Error("Duplicate studio");
      const url = new URL(arg.slice(9));
      if (url.protocol !== "https:" || url.origin !== arg.slice(9))
        throw Error("Use an exact HTTPS origin");
      studio = url.origin;
    } else if (
      ["--no-open", "--claude", "--mcp", "--doctor", "--local"].includes(arg)
    ) {
      if (flags.has(arg)) throw Error("Duplicate flag");
      flags.add(arg);
    } else if (arg.startsWith("-") || folder || !arg || /[\x00-\x1f]/.test(arg))
      throw Error("Invalid option or path");
    else folder = arg;
  }
  if (studio && flags.has("--local")) throw Error("Select one studio");
  if (flags.has("--claude") && flags.has("--mcp"))
    throw Error("Select one agent mode");
  const pinned =
    typeof QUIL_STUDIO_ORIGIN === "string" ? QUIL_STUDIO_ORIGIN : "";
  if (pinned && ((studio && studio !== pinned) || flags.has("--local")))
    throw Error("Studio origin is pinned");
  studio = pinned || studio;
  return {
    folder: resolve(folder ?? "."),
    studio,
    claude: flags.has("--claude"),
    agent: flags.has("--claude") || flags.has("--mcp"),
    doctor: flags.has("--doctor"),
    open: !flags.has("--no-open"),
  };
}

export async function inspect(folder, dependencyRoot) {
  const root = await authorize(folder);
  if (
    root.path === parse(root.path).root ||
    root.path === homedir() ||
    /[\x00-\x1f]/.test(root.path)
  )
    throw Error("Select an application folder");
  const file = join(root.path, "package.json");
  const stat = await lstat(file);
  if (!stat.isFile() || stat.size > 524288)
    throw Error("Invalid project manifest");
  const pkg = JSON.parse(await readFile(file, "utf8"));
  if (!pkg || typeof pkg !== "object" || Array.isArray(pkg))
    throw Error("Invalid manifest");
  const deps = { ...pkg.devDependencies, ...pkg.dependencies };
  const framework = deps.next
    ? "Next.js"
    : deps.vite && deps.react
      ? "React/Vite"
      : pkg.workspaces
        ? "workspace"
        : "unknown";
  const roots = [root.path],
    manifests = [pkg];
  if (dependencyRoot && dependencyRoot !== root.path) {
    const parent = await authorize(dependencyRoot);
    if (
      parent.path !== dependencyRoot ||
      !root.path.startsWith(parent.path + sep)
    )
      throw Error("Invalid dependency workspace");
    const path = join(parent.path, "package.json");
    const info = await lstat(path);
    if (!info.isFile() || info.size > 524288)
      throw Error("Invalid workspace manifest");
    manifests.push(JSON.parse(await readFile(path, "utf8")));
    roots.push(parent.path);
    await checkRoot(parent);
  }
  const locks = new Set();
  for (const dir of roots) {
    for (const [file, name] of [
      ["package-lock.json", "npm"],
      ["npm-shrinkwrap.json", "npm"],
      ["pnpm-lock.yaml", "pnpm"],
      ["yarn.lock", "yarn"],
    ]) {
      if (
        await lstat(join(dir, file)).then(
          (s) => s.isFile(),
          () => false,
        )
      )
        locks.add(name);
    }
  }
  for (const manifest of manifests) {
    const declared = /^(npm|yarn|pnpm)@/.exec(
      typeof manifest.packageManager === "string"
        ? manifest.packageManager
        : "",
    )?.[1];
    if (declared) locks.add(declared);
  }
  const manager =
    locks.size === 1
      ? [...locks][0]
      : locks.size
        ? "ambiguous"
        : "undetermined";
  const available = async (...parts) =>
    (
      await Promise.all(
        roots.map((dir) =>
          access(join(dir, "node_modules", ...parts)).then(
            () => true,
            () => false,
          ),
        ),
      )
    ).some(Boolean);
  const installed = await available();
  const missing = [];
  for (const name of ["react", "react-dom", "vite", "next"]) {
    if (deps[name] && !(await available(name, "package.json")))
      missing.push(name);
  }
  const dev = typeof pkg.scripts?.dev === "string";
  await checkRoot(root);
  const report =
    framework +
    "; package manager " +
    manager +
    (roots.length > 1 ? "; workspace node_modules " : "; local node_modules ") +
    (installed ? "present" : "absent") +
    "; dev script " +
    (dev ? "declared" : "absent") +
    (missing.length
      ? "; check workspace resolution for " + missing.join(", ")
      : "");
  return {
    root,
    report,
    prompt:
      "After I select this application in Quil, call quil.connect then quil.get_capabilities. Confirm the project matches your workspace. Inspect setup for " +
      report +
      ". Check the actual workspace and lockfile before proposing a development command. Ask before any dependency installation, script, source or configuration change. Never edit production configuration or start another server automatically. Wait for my studio launch approval, then check quil.get_status. Report unsupported or missing evidence.",
  };
}

// Exclusive session record per real workspace. Never steal a lock after a crash.
export async function claim(root) {
  const dir = join(homedir(), ".quil-connect");
  await mkdir(dir, { mode: 0o700 }).catch((e) => {
    if (e.code !== "EEXIST") throw e;
  });
  const st = await lstat(dir);
  if (
    !st.isDirectory() ||
    (process.getuid && (st.uid !== process.getuid() || st.mode & 0o077))
  )
    throw Error("Unsafe session directory");
  const id = hash([root.dev, root.ino, root.ino ? "" : root.path].join(":"));
  const path = join(dir, id + ".json");
  const file = await open(path, "wx", 0o600);
  const identity = await file.stat();
  return {
    path,
    dir,
    async publish(data) {
      await file.writeFile(
        JSON.stringify({ pid: process.pid, version, ...data }),
      );
      await file.sync();
    },
    async release() {
      await file.close();
      const current = await lstat(path);
      if (current.ino !== identity.ino || current.dev !== identity.dev)
        throw Error("Session file changed");
      await unlink(path);
    },
  };
}

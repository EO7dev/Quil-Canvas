import { dependencyRoot } from "./workspace.mjs";
import { createHash } from "node:crypto";
import { execFileSync, fork } from "node:child_process";
import { readdirSync, readFileSync, lstatSync, realpathSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const allowed = (path) =>
  !path
    .split("/")
    .some(
      (s) =>
        !s ||
        s.startsWith(".") ||
        ["dist", "build", "coverage", "node_modules"].includes(s),
    ) &&
  !path.includes("\\") &&
  /\.(?:[mc]?[jt]sx?|html|css|json|svg|png|webp|avif|jpe?g|gif|woff2?|ttf|otf|ico)$/i.test(
    path,
  );
const limit = 32 * 1024 * 1024;
export function snapshot(root, base) {
  const files = new Map();
  let size = 0,
    count = 0;
  function budget(n) {
    if ((size += n) > limit || ++count > 2500)
      throw Error("Capture source limit exceeded");
  }
  if (base) {
    const git = (args, input) =>
      execFileSync("git", args, {
        cwd: root,
        input,
        maxBuffer: limit + 1024 * 1024,
        timeout: 5000,
      });
    const entries = [];
    for (const row of git(["ls-tree", "-rlz", base, "--", "."])
      .toString()
      .split("\0")) {
      if (!row) continue;
      const [meta, ...parts] = row.split("\t"),
        path = parts.join("\t");
      if (!allowed(path)) continue;
      const [mode, type, sha, n] = meta.split(/ +/);
      if (type !== "blob" || !mode.startsWith("100"))
        throw Error("Unsupported baseline link");
      budget(Number(n));
      entries.push({ sha, path, n: Number(n) });
    }
    const bytes = git(
      ["cat-file", "--batch"],
      entries.map((e) => e.sha + "\n").join(""),
    );
    let pos = 0;
    for (const { path, sha, n } of entries) {
      const end = bytes.indexOf(10, pos);
      if (bytes.toString("ascii", pos, end) !== sha + " blob " + n)
        throw Error("Incomplete baseline");
      files.set(path, bytes.subarray(end + 1, end + 1 + n));
      pos = end + n + 2;
    }
  } else {
    let scanned = 0;
    function walk(dir) {
      for (const f of readdirSync(join(root, dir), { withFileTypes: true })) {
        if (++scanned > 8000) throw Error("Capture file limit exceeded");
        const path = dir + f.name;
        if (f.isDirectory() && allowed(path + "/a.js")) walk(path + "/");
        else if (allowed(path)) {
          const full = join(root, path),
            stat = lstatSync(full);
          if (!stat.isFile() || realpathSync(full) !== full)
            throw Error("Unsupported source link");
          budget(stat.size);
          files.set(path, readFileSync(full));
        }
      }
    }
    walk("");
  }
  return files;
}
export function digest(files) {
  const hash = createHash("sha256");
  for (const path of [...files.keys()].sort()) {
    const data = files.get(path);
    hash.update(JSON.stringify([path, data.length])).update(data);
  }
  return hash.digest("hex");
}
async function render(payload) {
  const tmp = await mkdtemp(join(tmpdir(), "quil-review-"));
  try {
    return await new Promise((resolve, reject) => {
      const child = fork(new URL("./visual-worker.mjs", import.meta.url), [], {
        serialization: "advanced",
        stdio: ["ignore", "ignore", "inherit", "ipc"],
        execArgv: [],
      });
      const timer = setTimeout(
        () => {
          child.kill("SIGKILL");
          reject(Error("Timed out"));
        },
        payload.nextOrigin ? 45000 : 24000,
      );
      child.once("error", reject);
      child.once("exit", () => {
        clearTimeout(timer);
        reject(Error("Capture failed"));
      });
      child.once("message", (result) => {
        clearTimeout(timer);
        result ? resolve(result) : reject(Error("Render unavailable"));
      });
      child.send({ ...payload, tmp });
    });
  } finally {
    await rm(tmp, { recursive: true, force: true, maxRetries: 3 });
  }
}
export function visualReview(folder, session) {
  const root = realpathSync(folder),
    identity = lstatSync(root);
  function check() {
    const current = lstatSync(root);
    if (
      !current.isDirectory() ||
      current.dev !== identity.dev ||
      current.ino !== identity.ino ||
      realpathSync(root) !== root
    )
      throw Error();
  }
  let baseline,
    busy = false;
  try {
    baseline = snapshot(root, session?.base);
  } catch {}
  const label = session
    ? session.name + " · " + session.base.slice(0, 8)
    : "Launch baseline";
  const nextProject = (files) => {
    try {
      const pkg = JSON.parse(files.get("package.json").toString());
      return !!(pkg.dependencies?.next || pkg.devDependencies?.next);
    } catch {
      return false;
    }
  };
  const next = nextProject(baseline);
  const compare = async (query, cases, authorize) => {
    if (!next && !baseline?.has("index.html"))
      return {
        error: "Comparison requires a supported Next.js or Vite project.",
      };
    if (busy) return { error: "A capture is already running." };
    busy = true;
    try {
      check();
      const files = snapshot(root),
        revision = digest(files);
      const choices = cases
        .filter(
          (c) =>
            c.kind === "fixture" &&
            !c.stale &&
            c.route &&
            c.adapter &&
            c.expected,
        )
        .map(({ id, route, label, version }) => ({
          id,
          route,
          label: label || id,
          version,
        }));
      if (next && compare.services?.database && !compare.isolate)
        return {error:"Comparison disabled. Protected previews require isolated copies of the same database seed."};
      if (next !== nextProject(files))
        return { error: "Framework changed. Restart the session." };
      if (query === "status")
        return { label, revision, choices, ...(next ? { next: true } : {}) };
      if (next && JSON.parse(query).approveNext !== revision)
        return {
          error:
            "Review the current revision before running both Next.js snapshots.",
        };
      const { route, width, id, version } = JSON.parse(query);
      if (
        typeof route !== "string" ||
        !/^\/(?!\/)[a-zA-Z0-9_./~-]{0,240}$/.test(route) ||
        new URL(route, "http://localhost").pathname !== route ||
        ![390, 768, 1440].includes(width) ||
        typeof id !== "string"
      )
        throw Error();
      const scenario = id ? await authorize(id) : null;
      if (
        id &&
        (!choices.some(
          (c) => c.id === id && c.route === route && c.version === version,
        ) ||
          scenario.version !== version ||
          scenario.id !== id ||
          scenario.route !== route ||
          scenario.stale)
      )
        throw Error();
      if (
        ["package.json", "package-lock.json"].some(
          (p) =>
            files.has(p) !== baseline.has(p) ||
            (files.has(p) && !files.get(p).equals(baseline.get(p))),
        )
      )
        return {
          error: "Dependencies changed. Start a new comparison baseline.",
        };
      // Keep the supervisor in the parent so a killed screenshot worker
      // cannot orphan the dev server. Run one disposable build at a time.
      async function nextShot(source) {
        const { launch } = await import("./agent-preview.mjs");
        const { clean } = await import("./agent-files.mjs");
        const draft = await launch(
          root,
          source,
          "http://127.0.0.1:4200",
          false,
          compare.dependencyRoot,
        );
        try {
          const home=draft.basePath+(draft.trailingSlash||!draft.basePath?"/":"");
          const target=route==="/"?home:route;
          if(draft.basePath && target!==home && !target.startsWith(draft.basePath+"/"))throw Error("Unexpected mount");
          return await render({
            nextOrigin: draft.url,
            mount:draft.basePath,
            width,
            route:target,
            scenario,
          });
        } finally {
          try {
            await draft.close();
          } finally {
            clean(draft.base);
          }
        }
      }
      if (next && compare.services?.database && id) throw Error("Protected scenarios require a local fixture");
      const images = next && compare.services?.database
        ? await (await import("./protected-review.mjs")).protectedReview({
          root,tree:compare.dependencyRoot,baseline,files,route,width,
          fixture:compare.isolate,live:compare.services,
        })
        : next
        ? { before: await nextShot(baseline), after: await nextShot(files) }
        : await render({
            root,
            tree: compare.dependencyRoot,
            baseline,
            files,
            width,
            route,
            scenario,
          });
      check();
      if (
        digest(snapshot(root)) !== revision ||
        (id && (await authorize(id)).version !== version)
      )
        return { error: "Source or state changed during capture. Retry." };
      return { revision, ...images };
    } catch {
      return {
        error:
          "Could not verify both renders. Check Chromium, route, offline state and project dependencies.",
      };
    } finally {
      busy = false;
    }
  };
  compare.dependencyRoot = dependencyRoot(root, session?.tree);
  compare.branch = session?.name;
  return compare;
}

import { spawn, execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
  readdirSync,
  lstatSync,
  unlinkSync,
} from "node:fs";
import { join, resolve, relative, dirname } from "node:path";

function run(cwd, program, args, options = {}) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: "0" };
  for (const key of Object.keys(env))
    if (
      /^GIT_(DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY|PREFIX)$/.test(
        key,
      )
    )
      delete env[key];
  return execFileSync(program, args, {
    cwd,
    env,
    encoding: "utf8",
    timeout: 60000,
    stdio: ["ignore", "pipe", "inherit"],
    ...options,
  })?.trimEnd();
}
const git = (cwd, ...args) => run(cwd, "git", args);
const clean = (root) =>
  !git(root, "status", "--porcelain", "--untracked-files=normal");
const branch = (root) => git(root, "symbolic-ref", "--short", "HEAD");
const valid = (id) => /^[a-f0-9]{12}$/.test(id);

export function sessions(folder) {
  const source = realpathSync(folder);
  const repo = realpathSync(git(source, "rev-parse", "--show-toplevel"));
  const common = realpathSync(
    git(repo, "rev-parse", "--path-format=absolute", "--git-common-dir"),
  );
  const records = join(common, "quil-sessions");
  mkdirSync(records, { recursive: true, mode: 0o700 });
  if (!lstatSync(records).isDirectory()) throw Error("Invalid session storage");
  const path = (id) => join(dirname(repo), ".quil-" + id);
  const file = (id) => join(records, id + ".json");
  function read(id) {
    if (!valid(id)) throw Error("Invalid session ID");
    const data = JSON.parse(readFileSync(file(id), "utf8"));
    if (
      data.source !== source ||
      !/^([a-f0-9]{40}|[a-f0-9]{64})$/.test(data.base) ||
      git(repo, "check-ref-format", "--branch", data.target) !== data.target
    )
      throw Error("Session belongs to a different project");
    const tree = path(id),
      root = join(tree, relative(repo, source)),
      name = "quil/" + id;
    if (
      realpathSync(tree) !== tree ||
      realpathSync(root) !== root ||
      realpathSync(git(tree, "rev-parse", "--show-toplevel")) !== tree ||
      realpathSync(
        git(tree, "rev-parse", "--path-format=absolute", "--git-common-dir"),
      ) !== common ||
      branch(tree) !== name
    )
      throw Error(
        "Session worktree or branch changed. Inspect git worktree list.",
      );
    git(tree, "merge-base", "--is-ancestor", data.base, "HEAD");
    return { ...data, id, name, tree, root };
  }
  function create() {
    const target = branch(repo),
      base = git(repo, "rev-parse", "HEAD");
    if (!clean(repo))
      throw Error(
        "Save or stash changes first. The original checkout was left untouched.",
      );
    git(source, "ls-files", "--error-unmatch", "package.json");
    const id = randomUUID().slice(-12);
    writeFileSync(file(id), JSON.stringify({ source, base, target }), {
      flag: "wx",
      mode: 0o600,
    });
    try {
      git(repo, "worktree", "add", "-b", "quil/" + id, path(id), base);
    } catch (error) {
      unlinkSync(file(id));
      throw error;
    }
    console.error(
      "Design session " +
        id +
        " · " +
        path(id) +
        " · resume with --resume " +
        id,
    );
    return read(id);
  }
  function diff(id) {
    const { tree, base } = read(id);
    run(tree, "git", ["status", "--short"], { stdio: "inherit" });
    run(
      tree,
      "git",
      ["--no-pager", "diff", "--no-ext-diff", "--no-textconv", base, "--"],
      { stdio: "inherit" },
    );
  }
  function checkpoint(id, message) {
    const { tree } = read(id);
    if (!message?.trim() || clean(tree))
      throw Error("Provide a checkpoint message and make changes first.");
    if (
      git(tree, "ls-files", "--others", "--exclude-standard") ||
      git(tree, "ls-files", "-u")
    )
      throw Error("Review and stage new files or resolve conflicts first.");
    git(tree, "commit", "-am", message);
    return git(tree, "rev-parse", "HEAD");
  }
  function submit(id, execute = run) {
    const { tree, target, name, base } = read(id);
    if (!clean(tree) || git(tree, "rev-parse", "HEAD") === base)
      throw Error("Save a checkpoint and review outstanding files first.");
    const remote = git(tree, "remote", "get-url", "--push", "--all", "origin");
    if (
      !/^(https:\/\/github\.com\/|git@github\.com:)[\w.-]+\/[\w.-]+$/.test(
        remote,
      ) ||
      git(tree, "remote", "get-url", "origin") !== remote
    )
      throw Error("Expected a matching GitHub origin.");
    execute(tree, "gh", ["auth", "status", "--hostname", "github.com"]);
    execute(tree, "git", [
      "push",
      "origin",
      "refs/heads/" + name + ":refs/heads/" + name,
    ]);
    return execute(tree, "gh", [
      "pr",
      "create",
      "--repo",
      remote.split(/github\.com[/:]/)[1].replace(/\.git$/, ""),
      "--base",
      target,
      "--head",
      name,
      "--fill",
    ]);
  }
  function remove(id) {
    const { tree, name, target } = read(id);
    if (!clean(tree)) throw Error("Worktree has unsaved changes.");
    if (
      git(
        tree,
        "ls-files",
        "--others",
        "--ignored",
        "--exclude-standard",
        "--",
        ":(exclude)node_modules/**",
      )
    )
      throw Error("Review ignored files outside node_modules before cleanup.");
    git(repo, "merge-base", "--is-ancestor", name, "refs/heads/" + target);
    git(repo, "worktree", "remove", tree);
    git(repo, "branch", "-d", name);
    unlinkSync(file(id));
  }
  return {
    read,
    create,
    diff,
    checkpoint,
    submit,
    remove,
    list: () =>
      readdirSync(records)
        .filter((f) => /^[a-f0-9]{12}\.json$/.test(f))
        .map((f) => f.slice(0, 12)),
  };
}
// Only run npm for the explicitly selected design worktree. Do not guess
// across package managers, follow a linked manifest, or run lifecycle hooks.
export function installMode(tree) {
  if (realpathSync(tree) !== tree) throw Error("Session directory changed");
  const file = (name) => {
    const stat = lstatSync(join(tree, name), { throwIfNoEntry: false });
    if (stat && !stat.isFile()) throw Error("Invalid " + name);
    return !!stat;
  };
  if (!file("package.json")) return;
  const pkg = JSON.parse(
    readFileSync(join(tree, "package.json"), "utf8").replace(/^\uFEFF/, ""),
  );
  if (
    (pkg.packageManager && !/^npm@/.test(pkg.packageManager)) ||
    ["pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb"].some(file)
  )
    return;
  const modules = lstatSync(join(tree, "node_modules"), {
    throwIfNoEntry: false,
  });
  if (modules && !modules.isDirectory())
    throw Error("Linked dependency directory");
  return file("package-lock.json") || file("npm-shrinkwrap.json")
    ? "ci"
    : "install";
}
export async function install(tree, mode) {
  if (!mode || mode !== installMode(tree))
    throw Error("Review the workspace package manager again");
  const cli = process.env.npm_execpath;
  if (!cli || !/npm-cli\.js$/.test(realpathSync(cli)))
    throw Error("Start Studio using npm run studio");
  await new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        cli,
        mode,
        "--ignore-scripts",
        "--no-audit",
        "--no-fund",
        ...(mode === "install" ? ["--package-lock=true"] : []),
      ],
      {
        cwd: tree,
        stdio: ["ignore", "inherit", "inherit"],
        timeout: 240000,
      },
    );
    child.once("error", reject);
    child.once("close", (code) =>
      code === 0
        ? resolve()
        : reject(Error("npm failed. Check the Studio terminal and retry.")),
    );
  });
}

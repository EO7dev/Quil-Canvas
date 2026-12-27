import { readFileSync, realpathSync, lstatSync } from "node:fs";
import { isAbsolute, resolve, relative, sep } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import type {
  FileId,
  Source,
  Revision,
  ProjectId,
} from "../../../contracts/Quil-Engine-Contract";
import { refuse } from "../mapping/result.ts";

const unsupported = (name: string) =>
  /^(node_modules|dist|build|coverage|generated|vendor|\.\.?|\..+)$/i.test(
    name,
  );
const outside = () =>
  refuse(
    "OUTSIDE_ROOT",
    "File is outside the approved source set.",
    "Choose a regular project source file.",
    "project",
  );

// Only the trusted host supplies paths. Browser evidence can never add a file.
export function openSources(
  root: string,
  approved: readonly string[],
  buildInputs: readonly string[] = [],
  allowModules = false,
  lease?: ReturnType<import("./registry.ts").Registry["lease"]>,
) {
  if (
    typeof root !== "string" ||
    !root ||
    !Array.isArray(approved) ||
    !Array.isArray(buildInputs) ||
    buildInputs.some(
      (name) => typeof name !== "string" || name.includes("\0"),
    ) ||
    approved.some((name) => typeof name !== "string" || name.includes("\0")) ||
    !approved.length ||
    new Set([...approved, ...buildInputs]).size !==
      approved.length + buildInputs.length
  )
    refuse(
      "INVALID_INPUT",
      "Supply a root and distinct source filenames.",
      "Check the approved file list.",
      "project",
    );
  let directory: string;
  try {
    directory = realpathSync(root);
    if (!lstatSync(directory).isDirectory()) throw Error();
  } catch {
    return refuse(
      "PROJECT_INVALID",
      "Project directory unavailable.",
      "Choose an accessible project folder.",
      "project",
    );
  }
  if (lease && (!lease.valid() || lease.root !== directory)) return outside();
  const project = lease?.projectId ?? lease?.catalog.id ?? (randomUUID() as ProjectId);
  function load(name: string, build = false): Source {
    if (
      !name ||
      isAbsolute(name) ||
      name.includes("\\") ||
      name.split("/").some((p) => !p || unsupported(p))
    )
      return outside();
    if (
      !(
        build
          ? /\.(?:[cm]?[jt]s|json|css|html|ya?ml|lock)$/
          : /\.(?:jsx?|tsx?|css)$/
      ).test(name) ||
      /\.(?:generated|min|d)\./i.test(name) ||
      (/\.module\./i.test(name) &&
        !(allowModules && !build && /\.module\.css$/.test(name)))
    )
      refuse(
        "UNSUPPORTED",
        "Only authored JSX and plain CSS are supported.",
        "Choose the original source.",
        "project",
      );
    const path = resolve(directory, name);
    if (relative(directory, path).split(sep).join("/") !== name)
      return outside();
    let bytes: Buffer;
    try {
      if (
        realpathSync(path) !== path ||
        !lstatSync(path).isFile() ||
        lstatSync(path).nlink !== 1
      )
        return outside();
      bytes = readFileSync(path);
    } catch (error) {
      if (error instanceof Error && "fault" in error) throw error;
      refuse(
        "STALE_REVISION",
        "A required file is missing or unreadable.",
        "Check the source files and reopen the mapping session.",
        "project",
      );
    }
    const text = bytes.toString("utf8");
    if (!Buffer.from(text).equals(bytes) || text.includes("\0"))
      refuse(
        "UNSUPPORTED",
        "Source must be lossless UTF-8.",
        "Check the source encoding.",
        "project",
      );
    return {
      file: name as FileId,
      text,
      revision: createHash("sha256").update(bytes).digest("hex") as Revision,
    };
  }

  if (lease) {
    if (buildInputs.some((name) => !lease.allowsInput(name))) return outside();
    for (const name of approved) lease.resolve(name);
  }
  const sources = approved.map((name) => load(name));
  const inputs = buildInputs.map((name) => load(name, true));
  const checks = new Set<() => boolean>();
  const byPath = new Map(
    sources.map((s) => [resolve(directory, s.file).split(sep).join("/"), s]),
  );
  if (lease) {
    const mapped = sources.map((s) => ({
      name: s.file,
      revision: lease.resolve(s.file).revision,
    }));
    if (mapped.some((item, i) => item.revision !== sources[i].revision))
      refuse(
        "STALE_REVISION",
        "Index and mapper revisions disagree.",
        "Rescan before mapping.",
        "project",
      );
    if (!lease.inputsCurrent())
      refuse(
        "STALE_REVISION",
        "Build inputs changed.",
        "Rescan the workspace.",
        "project",
      );
    checks.add(lease.inputsCurrent);
  }
  let closed = false,
    stale = false;
  function check() {
    if (closed)
      refuse(
        "STALE_TARGET",
        "The project is closed.",
        "Open a new session.",
        "project",
      );
    try {
      if (
        !stale &&
        [...checks].every((fn) => fn()) &&
        inputs.every((s) => load(s.file, true).revision === s.revision) &&
        sources.every((s) => load(s.file).revision === s.revision)
      )
        return;
    } catch (error) {
      stale = true;
      throw error;
    }
    stale = true;
    refuse(
      "STALE_REVISION",
      "A source dependency changed.",
      "Reopen the mapping session to refresh the source index.",
      "project",
    );
  }
  return {
    directory,
    project,
    sources,
    byPath,
    inputs,
    invalidateBuild() {
      stale = true;
    },
    validateEnvironment(fn: () => boolean) {
      checks.add(fn);
    },
    check,
    invalidate(id: ProjectId, file: FileId) {
      if (
        project === id &&
        [...sources, ...inputs].some((s) => s.file === file)
      )
        stale = true;
    },
    close() {
      checks.clear();
      closed = true;
    },
  };
}
export type Sources = ReturnType<typeof openSources>;

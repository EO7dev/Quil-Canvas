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
export function openSources(root: string, approved: readonly string[]) {
  if (
    typeof root !== "string" ||
    !root ||
    !Array.isArray(approved) ||
    approved.some((name) => typeof name !== "string" || name.includes("\0")) ||
    !approved.length ||
    new Set(approved).size !== approved.length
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
  const project = randomUUID() as ProjectId;
  function load(name: string): Source {
    if (
      !name ||
      isAbsolute(name) ||
      name.includes("\\") ||
      name.split("/").some((p) => !p || unsupported(p))
    )
      return outside();
    if (
      !/\.(?:jsx?|tsx?|css)$/.test(name) ||
      /\.(?:module|generated|min|d)\./i.test(name)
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
      if (realpathSync(path) !== path || !lstatSync(path).isFile())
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

  const sources = approved.map(load);
  const byPath = new Map(
    sources.map((s) => [resolve(directory, s.file).split(sep).join("/"), s]),
  );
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
      if (!stale && sources.every((s) => load(s.file).revision === s.revision))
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
    check,
    invalidate(id: ProjectId, file: FileId) {
      if (project === id && sources.some((s) => s.file === file)) stale = true;
    },
    close() {
      closed = true;
    },
  };
}
export type Sources = ReturnType<typeof openSources>;

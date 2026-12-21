import { createHash, randomUUID } from "node:crypto";
import { constants, type Stats } from "node:fs";
import { lstat, open, realpath, readdir } from "node:fs/promises";
import { join } from "node:path";
import { refuse } from "../mapping/result.ts";
import type {
  Code,
  Id,
  Revision,
} from "../../../contracts/Quil-Engine-Contract";
export const id = <K extends string>() => randomUUID() as Id<K>;
export const hash = (data: string | Buffer) =>
  createHash("sha256").update(data).digest("hex");
export function fail(
  code: Code,
  message: string,
  next = "Rescan the project or choose the folder again.",
): never {
  return refuse(code, message, next, "project");
}
export function outside(): never {
  return fail(
    "OUTSIDE_ROOT",
    "The workspace does not authorize this item.",
    "Choose the correct workspace and request a fresh file ID.",
  );
}
export function invalid(file: string): never {
  return fail(
    "PROJECT_INVALID",
    "Invalid or missing project metadata in " + file,
    "Repair " + file + " and discover the workspace again.",
  );
}
export function stale(file: string): never {
  return fail(
    "STALE_REVISION",
    "Cannot confirm current contents of " + file,
    "Check the file and read permissions, then rescan.",
  );
}
export function limit(resource: string): never {
  return fail(
    "UNSUPPORTED",
    "Discovery limit reached for " + resource,
    "Choose a smaller application folder.",
  );
}
export const skipped =
  /^(?:\.|node_modules$|dist$|build$|coverage$|vendor$|generated$|out$|target$)/i;
export const authored = /\.(?:[cm]?[jt]sx?|css)$/i;
export function safe(name: string) {
  return (
    typeof name === "string" &&
    name.length <= 4096 &&
    !/[\\:\x00-\x1f]/.test(name) &&
    name.split("/").every((s) => s && !skipped.test(s))
  );
}
export type Root = { path: string; dev: number; ino: number };
export async function authorize(path: string): Promise<Root> {
  try {
    const canonical = await realpath(path),
      st = await lstat(canonical);
    if (st.isDirectory()) return { path: canonical, dev: st.dev, ino: st.ino };
  } catch {
    return invalid("selected folder");
  }
  return invalid("selected folder");
}
export async function checkRoot(root: Root) {
  const st = await lstat(root.path).catch(outside);
  if (
    !st.isDirectory() ||
    st.dev !== root.dev ||
    st.ino !== root.ino ||
    (await realpath(root.path).catch(outside)) !== root.path
  )
    outside();
}
async function stat(path: string, name: string): Promise<Stats> {
  const st = await lstat(path).catch(() => stale(name));
  if (
    !st.isFile() ||
    st.nlink !== 1 ||
    (await realpath(path).catch(() => stale(name))) !== path
  )
    outside();
  if (st.size > 4 * 1024 * 1024) limit(name);
  return st;
}
export async function source(root: Root, name: string) {
  if (!safe(name)) outside();
  await checkRoot(root);
  const path = join(root.path, name),
    before = await stat(path, name);
  const fd = await open(
    path,
    constants.O_RDONLY |
      (constants.O_NOFOLLOW ?? 0) |
      (constants.O_NONBLOCK ?? 0),
  ).catch(() => stale(name));
  try {
    const opened = await fd.stat();
    if (
      !opened.isFile() ||
      opened.nlink !== 1 ||
      opened.ino !== before.ino ||
      opened.dev !== before.dev
    )
      outside();
    if (opened.size > 4 * 1024 * 1024) limit(name);
    const bytes = Buffer.alloc(opened.size);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await fd.read(
        bytes,
        offset,
        bytes.length - offset,
        offset,
      );
      if (!bytesRead) stale(name);
      offset += bytesRead;
    }
    const after = await stat(path, name);
    await checkRoot(root);
    if (
      after.dev !== opened.dev ||
      after.ino !== opened.ino ||
      after.ctimeMs !== opened.ctimeMs ||
      after.size !== opened.size
    )
      stale(name);
    const text = bytes.toString("utf8");
    if (!Buffer.from(text).equals(bytes) || text.includes("\0"))
      fail(
        "UNSUPPORTED",
        "Unsupported encoding in " + name,
        "Use lossless UTF-8 and rescan.",
      );
    const crlf = text.includes("\r\n"),
      lf = /(?<!\r)\n/.test(text);
    return {
      text,
      revision: hash(bytes) as Revision,
      encoding: text.startsWith("\uFEFF")
        ? ("utf8-bom" as const)
        : ("utf8" as const),
      newline:
        /\r(?!\n)/.test(text) || (crlf && lf)
          ? ("mixed" as const)
          : crlf
            ? ("crlf" as const)
            : lf
              ? ("lf" as const)
              : ("none" as const),
    };
  } catch (e) {
    if (e instanceof Error && "fault" in e) throw e;
    return stale(name);
  } finally {
    await fd.close();
  }
}
export async function entries(root: Root, dir = "") {
  if (dir && !safe(dir)) outside();
  await checkRoot(root);
  const path = join(root.path, dir);
  if ((await realpath(path).catch(() => stale(dir || "workspace"))) !== path)
    outside();
  return (
    await readdir(path, { withFileTypes: true }).catch(() =>
      stale(dir || "workspace"),
    )
  ).sort((a, b) => a.name.localeCompare(b.name));
}
export async function walk(
  root: Root,
  visit: (file: string) => Promise<void>,
  cancel: () => void,
  workspace = false,
) {
  let count = 0;
  async function scan(dir: string) {
    cancel();
    const items = await entries(root, dir);
    if (dir && !workspace && items.some((x) => x.name === "package.json"))
      return;
    for (const item of items) {
      cancel();
      if (++count > 50000) limit("directory entries");
      const name = dir ? dir + "/" + item.name : item.name;
      if (!safe(name)) continue;
      if (item.isDirectory()) {
        if (name.split("/").length > 48) limit("directory depth");
        await scan(name);
      } else if (item.isFile()) await visit(name);
    }
  }
  await scan("");
}

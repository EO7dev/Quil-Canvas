import { readFile, rename, writeFile, rm, lstat } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { read } from "../src/engine/stylesheet.mjs";
export function store(file) {
  let busy = false;
  async function load() {
    if (!(await lstat(file)).isFile())
      throw Error("Expected a regular stylesheet");
    const css = await readFile(file, "utf8");
    read(css, "operating");
    return css;
  }
  async function save(base, next) {
    if (busy) throw Error("Write in progress");
    busy = true;
    const tmp = file + "." + randomUUID();
    try {
      read(next, "operating");
      await writeFile(tmp, next, { flag: "wx" });
      if ((await load()) !== base)
        throw Error(
          "File changed externally. Review your draft and reopen before continuing.",
        );
      await rename(tmp, file);
    } finally {
      busy = false;
      await rm(tmp, { force: true });
    }
  }
  return { load, save };
}

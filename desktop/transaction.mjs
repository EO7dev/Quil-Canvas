// Private single-file transaction boundary. No renderer-supplied paths or grants.
import { randomUUID, createHash } from "node:crypto";
import { open, realpath, lstat, readFile, rename, rm } from "node:fs/promises";
import { dirname, join, basename } from "node:path";
export const revision = (text) =>
  createHash("sha256").update(text).digest("hex");
export function fault(code, message = code) {
  return Object.assign(new Error(message), { code });
}
export async function snapshot(file) {
  const stat = await lstat(file);
  if (!stat.isFile() || stat.nlink !== 1 || (await realpath(file)) !== file)
    throw fault("OUTSIDE_ROOT");
  const bytes = await readFile(file);
  const text = bytes.toString("utf8");
  if (!Buffer.from(text).equals(bytes)) throw fault("UNSUPPORTED");
  return { text, revision: revision(bytes), mode: stat.mode & 0o777 };
}
async function replace(file, text, mode, check) {
  const temp = join(
    dirname(file),
    "." + basename(file) + "." + randomUUID() + ".tmp",
  );
  const handle = await open(temp, "wx", 0o600);
  try {
    try {
      await handle.writeFile(text);
      await handle.chmod(mode);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await check();
    await rename(temp, file);
    if (process.platform !== "win32") {
      const dir = await open(dirname(file), "r");
      try {
        await dir.sync();
      } finally {
        await dir.close();
      }
    }
  } finally {
    await rm(temp, { force: true });
  }
}
const locks = new Set();
export function transactions(
  file,
  { dependencies = [], checkpoint = () => {} } = {},
) {
  const project = revision(file);
  const journal = join(dirname(file), ".quil-" + basename(file) + ".json");
  const tickets = new WeakSet();
  let environment;
  const state = async () =>
    Promise.all(dependencies.map(async (p) => (await snapshot(p)).revision));
  async function check() {
    if (
      !environment ||
      JSON.stringify(environment) !== JSON.stringify(await state())
    )
      throw fault(
        "STALE_REVISION",
        "A project input changed. Reopen the project.",
      );
  }
  async function lock(fn) {
    if (locks.has(file)) throw fault("BUSY");
    locks.add(file);
    try {
      return await fn();
    } finally {
      locks.delete(file);
    }
  }
  async function pending() {
    try {
      const entry = JSON.parse((await snapshot(journal)).text);
      if (
        entry.project !== project ||
        entry.receipt.project !== project ||
        entry.receipt.before.revision !== revision(entry.before) ||
        entry.receipt.after.revision !== revision(entry.after) ||
        entry.receipt.after.file !== basename(file)
      )
        throw fault("RECOVERY_REQUIRED");
      return entry;
    } catch (e) {
      if (e.code === "ENOENT") return null;
      throw fault("RECOVERY_REQUIRED");
    }
  }
  async function reconcile() {
    const entry = await pending();
    if (!entry) return { result: "clean" };
    const disk = await snapshot(file);
    if (disk.text === entry.after) return { result: "saved", entry };
    if (disk.text !== entry.before) return { result: "conflict", entry };
    await rm(journal);
    return { result: "original-intact", entry };
  }
  async function recover() {
    return lock(async () => {
      environment = await state();
      const result = await reconcile();
      if (
        result.result === "saved" &&
        JSON.stringify(result.entry.dependencies) !==
          JSON.stringify(environment)
      )
        throw fault(
          "RECOVERY_REQUIRED",
          "A dependency changed during recovery. Review the saved source before resuming.",
        );
      return result;
    });
  }
  function authorize({ before, after, command, intent }) {
    const version = (text) => ({
      file: basename(file),
      revision: revision(text),
    });
    const receipt = {
      command,
      transaction: randomUUID(),
      intent,
      project,
      before: version(before),
      after: version(after),
    };
    const ticket = Object.freeze({
      before,
      after,
      project,
      dependencies: Object.freeze([...environment]),
      receipt: Object.freeze({
        ...receipt,
        before: Object.freeze(receipt.before),
        after: Object.freeze(receipt.after),
      }),
    });
    tickets.add(ticket);
    return ticket;
  }
  async function persist(ticket) {
    if (!tickets.delete(ticket)) throw fault("INVALID_PATCH");
    return lock(async () => {
      if (await pending()) throw fault("RECOVERY_REQUIRED");
      const { before, after, receipt } = ticket;
      const current = await snapshot(file);
      if (current.text !== before)
        throw fault("STALE_REVISION", "File changed externally.");
      if (before === after) throw fault("INVALID_PATCH");
      if (!(current.mode & 0o222))
        throw fault("WRITE_FAILED", "Source is read-only.");
      await check();
      await replace(journal, JSON.stringify(ticket), 0o600, async () => {
        if (await pending()) throw fault("RECOVERY_REQUIRED");
      });
      try {
        await checkpoint("journaled", receipt);
        await replace(file, after, current.mode, async () => {
          await checkpoint("prepared", receipt);
          await check();
          const latest = await snapshot(file);
          if (latest.text !== before || latest.mode !== current.mode)
            throw fault("STALE_REVISION", "File changed externally.");
        });
        await checkpoint("replaced", receipt);
        if ((await snapshot(file)).text !== after)
          throw fault("RECOVERY_REQUIRED");
        return { state: "saved", receipt };
      } catch (error) {
        let actual;
        try {
          actual = await reconcile();
        } catch {}
        if (actual?.result === "saved") return { state: "saved", receipt };
        if (actual?.result === "original-intact") throw error;
        return {
          state: "uncertain",
          transaction: receipt.transaction,
          command: receipt.command,
          error: "RECOVERY_REQUIRED",
        };
      }
    });
  }
  async function acknowledge(receipt) {
    await lock(async () => {
      const entry = await pending();
      if (
        entry?.receipt.transaction !== receipt.transaction ||
        entry.after !== (await snapshot(file)).text
      )
        throw fault("RECOVERY_REQUIRED");
      await rm(journal);
    });
  }
  return { authorize, persist, check, recover, acknowledge };
}

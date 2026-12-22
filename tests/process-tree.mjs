import { test } from "node:test";
import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { guardChild } from "../runtime/windows-job.mjs";
import { setTimeout as wait } from "node:timers/promises";

if (process.argv[2] === "owned") {
  const { spawn } = await import("node:child_process");
  process.once("message", () => {
    const descendant = spawn(
      process.execPath,
      ["-e", "setInterval(()=>{},1000)"],
      { stdio: "ignore" },
    );
    process.send(descendant.pid);
  });
  process.on("disconnect", () => process.exit());
} else {
  test(
    "Windows job contains descendants before startup and closes them on child exit",
    { skip: process.platform !== "win32", timeout: 20000 },
    async (t) => {
      const child = fork(new URL(import.meta.url), ["owned"], {
        execArgv: [],
        stdio: ["ignore", "ignore", "ignore", "ipc"],
      });
      t.after(() => child.kill());
      const guard = guardChild(child);
      t.after(() => guard.close());
      await guard.ready;
      const message = once(child, "message");
      child.send("start");
      const [pid] = await message;
      process.kill(pid, 0);
      child.kill();
      await guard.close();
      for (let i = 0; i < 50; i++) {
        try {
          process.kill(pid, 0);
        } catch (e) {
          assert.equal(e.code, "ESRCH");
          return;
        }
        await wait(50);
      }
      assert.fail("Descendant survived shutdown");
    },
  );
}

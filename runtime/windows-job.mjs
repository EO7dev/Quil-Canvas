import { spawn } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Do not send startup instructions until the waiting child belongs to the job.
export function guardChild(child) {
  const shell = join(
    process.env.SystemRoot,
    "System32",
    "WindowsPowerShell",
    "v1.0",
    "powershell.exe",
  );
  const guard = spawn(
    shell,
    [
      "-NoProfile",
      "-NonInteractive",
      "-File",
      fileURLToPath(new URL("./windows-job.ps1", import.meta.url)),
      String(child.pid),
    ],
    { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] },
  );
  const done = new Promise((resolve) => guard.once("close", resolve));
  const ready = new Promise((resolve, reject) => {
    let output = "";
    guard.stdout.setEncoding("utf8");
    guard.stdout.on("data", (part) => {
      output += part;
      if (output.trim() === "assigned") resolve();
      else if (output.length > 64) reject(Error("JOB_FAILED"));
    });
    guard.once("error", reject);
    guard.once("close", () => reject(Error("JOB_FAILED")));
    guard.stdin.on("error", reject);
  });
  child.once("exit", () => guard.stdin.end());
  return {
    ready,
    async close() {
      guard.stdin.end();
      const timer = setTimeout(() => guard.kill(), 3000);
      try {
        await done;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

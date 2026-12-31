#!/usr/bin/env node
import { execFile } from "node:child_process";
import { join } from "node:path";
import { checkVersion } from "./versions.mjs";
import { startLocal } from "../runtime/local.mjs";
import { checkRoot } from "../src/engine/project/disk.ts";
import { version, options, inspect, claim } from "./project.mjs";
import { bridge, register, executable } from "./agent.mjs";

async function launch(url, root) {
  const windows = process.platform === "win32";
  const program = windows
    ? join(process.env.SystemRoot, "System32", "rundll32.exe")
    : process.platform === "darwin"
      ? "/usr/bin/open"
      : await executable("xdg-open", root);
  if (!program) throw Error();
  await new Promise((resolve, reject) =>
    execFile(
      program,
      windows ? ["url.dll,FileProtocolHandler", url] : [url],
      { timeout: 8000, windowsHide: true },
      (err) => (err ? reject(err) : resolve()),
    ),
  );
}

export async function runConnector(argv, review) {
  if (argv.length === 1 && argv[0] === "--version") return console.log(version);
  if (argv.length === 1 && argv[0] === "--help")
    return console.log(
      "quil-connect [folder] [--studio=https://trusted-origin | --local] [--claude | --mcp] [--no-open] [--doctor] | --check-update\nRun only in a trusted project. Keep this terminal open. Ctrl+C stops the session.",
    );
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major !== 24 || minor < 11) throw Error("NODE");
  if (argv.length === 1 && argv[0] === "--check-update")
    return console.log(await checkVersion());
  const opt = options(argv);
  if (!opt.doctor) console.error("Checking project files and installed dependencies…");
  const { root, report, prompt } = await inspect(opt.folder, opt.studio ? undefined : review?.dependencyRoot);
  console.error("Quil Connect " + version + " · " + report);
  if (opt.doctor) {
    console.error(
      "Claude Code: " +
        ((await executable("claude", root.path)) ? "detected" : "not found"),
    );
    console.error(prompt);
    return;
  }
  const end = Promise.withResolvers();
  const signals = ["SIGINT", "SIGTERM", "SIGHUP"];
  for (const signal of signals) process.on(signal, end.resolve);
  let session, host, disconnect;
  try {
    session = await claim(root);
    await checkRoot(root);
    console.error("Starting the local editor…");
    host = await startLocal(root.path, {
      studio: opt.studio, review, nextServices: review?.services,
      hybrid: true,
      connector: { version, root, closed: end.resolve },
    });
    if (opt.agent) {
      disconnect = await bridge(host, session, root);
      try {
        await register(session, root, opt.claude, review?.agents?.preferred);
      } catch {
        console.error(
          "Agent registration could not be confirmed. Check claude mcp list or restart with --mcp. Manual editing remains available.",
        );
      }
      console.error(prompt);
    } else await session.publish({});
    console.error(
      "Open the Quil editor below. Private one-time studio URL. Open within five minutes. Keep this process running. Ctrl+C to stop.",
    );
    console.log(host.url);
    if (opt.open)
      void launch(host.url, root.path).catch(() =>
        console.error("Open the private link manually."),
      );
    await end.promise;
  } finally {
    try {
      await disconnect?.();
    } finally {
      try {
        if (host)
          await host.stop().catch(() => {
            throw Error("STOP");
          });
      } finally {
        await session?.release();
        for (const signal of signals) process.off(signal, end.resolve);
      }
    }
  }
}
if(import.meta.main) runConnector(process.argv.slice(2)).catch((e) => {
  const message =
    e.message === "NODE"
      ? "Use Node 24.11 or newer in the 24.x line."
      : e.message === "UPDATE"
        ? "Could not verify npm release metadata. Keep the current version."
        : e.message === "STOP"
          ? "Check preview shutdown and recovery before restarting."
          : e.code === "EEXIST"
            ? "Session already claimed. Stop the other instance or inspect the session record after a crash."
            : "Check the project folder, package.json, session permissions and options. Run --help.";
  console.error("Quil Connect: " + message);
  process.exitCode = 1;
});

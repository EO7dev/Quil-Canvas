import { viteLaunch } from "./launch.mjs";
import { guardChild } from "./windows-job.mjs";
import { bridgeOptions } from "./vite-bridge.mjs";
import { fork } from "node:child_process";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { once } from "node:events";
import { hash } from "../src/engine/project/disk.ts";

function fault(
  code,
  message,
  nextAction = "Rescan the application and try again.",
) {
  throw Object.assign(Error(message), {
    fault: { module: "runtime", code, message, nextAction, retryable: true },
  });
}
const trust = () =>
  fault(
    "TRUST_REQUIRED",
    "Launch approval expired or the project changed.",
    "Review the current workspace and approve the script again.",
  );
const invalid = () =>
  fault(
    "INVALID_INPUT",
    "Invalid runtime request.",
    "Select the project and use its current controls.",
  );
function inspect(lease, script) {
  if (!lease.inputsCurrent()) trust();
  const { catalog: c, root, workspaceRoot } = lease;
  if (c.framework !== "react-vite" || c.packageManager === "unknown")
    fault(
      "UNSUPPORTED",
      "Choose a React/Vite application with a known package manager.",
      "Check the package manager or attach a running server.",
    );
  const manifest = readFileSync(join(root, "package.json"));
  if (hash(manifest) !== c.manifest) trust();
  const { scripts } = JSON.parse(manifest.toString().replace(/^\uFEFF/, ""));
  if (
    !c.scripts.includes(script) ||
    !viteLaunch(scripts[script]) ||
    scripts["pre" + script] ||
    scripts["post" + script]
  )
    fault(
      "UNSUPPORTED",
      "Use a Vite script with supported loopback options and no lifecycle hooks.",
      "Ask your agent to start the project with the Quil plugin and attach.",
    );
  const roots = [root, workspaceRoot];
  const installed = (dep) =>
    roots.find((dir) =>
      existsSync(join(dir, "node_modules", dep, "package.json")),
    );
  if (!installed("vite"))
    fault(
      "RUNTIME_MISSING",
      "Vite is missing.",
      "Install project dependencies outside Quil and rescan.",
    );
  if (c.missing.length || !installed("react") || !installed("react-dom"))
    fault(
      "RUNTIME_MISSING",
      "Missing application dependencies.",
      "Install dependencies outside Quil and rescan.",
    );
  if (!existsSync(join(root, "index.html")))
    fault(
      "PROJECT_INVALID",
      "The selected Vite application has no index.html.",
    );
  return scripts[script];
}

function local(origin) {
  if (!/^http:\/\/127\.0\.0\.1:[1-9]\d{3,4}$/.test(origin)) return false;
  const port = Number(origin.split(":").at(-1));
  return port >= 1024 && port <= 65535;
}
async function body(url) {
  const res = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(1800),
  });
  if (!res.ok || !res.body) throw Error();
  let size = 0;
  const parts = [];
  for await (const part of res.body) {
    if ((size += part.length) > 1048576) throw Error();
    parts.push(part);
  }
  return Buffer.concat(parts).toString();
}
// Compare served source to the selected index. Never evaluate a server response.
async function matches(lease, origin) {
  try {
    const names = lease.authored
      .filter((n) => /^[\w./-]+\.[jt]sx?$/.test(n))
      .sort(
        (a, b) =>
          Number(/(^|\/)main\./.test(b)) - Number(/(^|\/)main\./.test(a)),
      )
      .slice(0, 2);
    if (!names.length) return false;
    await body(origin + "/");
    const results = await Promise.all(
      names.map(async (name) => {
        const data = await body(origin + "/" + name + "?raw");
        const literal = /^export default ("(?:[^"\\]|\\.)*");?\s*$/.exec(data);
        const text = literal ? JSON.parse(literal[1]) : data;
        await lease.verifyFile(name);
        return text.length > 0 && hash(text) === lease.resolve(name).revision;
      }),
    );
    return results.every(Boolean) && lease.inputsCurrent();
  } catch {
    return false;
  }
}

async function terminate(child) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null)
    return;
  const group = process.platform !== "win32";
  const signal = (sig) => {
    try {
      if (group) process.kill(-child.pid, sig);
      else child.kill(sig);
    } catch (e) {
      if (e.code !== "ESRCH") throw e;
    }
  };
  if (child.exitCode === null && child.signalCode === null) {
    const exit = once(child, "exit");
    signal("SIGTERM");
    await Promise.race([exit, new Promise((r) => setTimeout(r, 1200).unref())]);
  }
  if (child.exitCode === null && child.signalCode === null) {
    signal("SIGKILL");
    await once(child, "exit");
  }
}

export function supervisor(
  registry,
  selected,
  studio,
  { port = 0, timeout = 15000, now = Date.now } = {},
) {
  let review,
    active,
    busy = false,
    closed = false,
    last;
  async function stop() {
    const a = active;
    if (!a) return;
    active = undefined;
    last = a.info.session;
    a.cancel?.();
    try {
      await terminate(a.child);
    } finally {
      await a.guard?.close();
    }
  }
  const current = (id) => {
    if (!active || active.info.session !== id)
      fault(
        "STALE_TARGET",
        "This preview session has ended.",
        "Reopen the application.",
      );
    return active;
  };
  async function handle(...args) {
    const [action, id, value] = args;
    if (closed) invalid();
    if (busy)
      fault(
        "BUSY",
        "Quil is still processing the previous request.",
        "Wait for the operation to finish.",
      );
    busy = true;
    try {
      if (action === "stop" && args.length === 2) {
        if (!active && id === last && id) return;
        current(id);
        await stop();
        return;
      }
      if (
        action === "recover" &&
        args.length === 2 &&
        id &&
        id === selected()
      ) {
        if (!active || active.info.project !== id)
          fault("STALE_TARGET", "No active preview for this project.");
        return active.info;
      }
      if (action === "status" && args.length === 2) {
        const a = current(id);
        if (!a.info.owned) {
          try {
            await body(a.info.origin + "/");
            if (
              a.info.bridge &&
              JSON.parse(await body(a.info.origin + "/__quil/identity"))
                .instance !== a.info.bridge
            )
              throw Error();
            current(id);
            a.info.phase = "running";
          } catch {
            a.info.phase = "failed";
          }
        }
        return a.info;
      }
      if (
        args.length !== 3 ||
        !id ||
        id !== selected() ||
        typeof value !== "string" ||
        !value
      )
        invalid();
      if (active)
        fault(
          "BUSY",
          "An application is already open.",
          "Stop the current preview first.",
        );
      if (action === "review") {
        review = undefined;
        const lease = registry.lease(id),
          command = inspect(lease, value);
        const grant = randomUUID(),
          c = lease.catalog;
        review = { lease, script: value, grant, until: now() + 60000 };
        return {
          grant,
          script: value + " → " + command,
          manager: c.packageManager,
          manifest: c.manifest,
          label: c.label,
        };
      }
      const info = {
        project: id,
        session: randomUUID(),
        origin: "",
        phase: "running",
        instrumented: action === "launch",
        owned: action === "launch",
      };
      if (action === "attach") {
        review = undefined;
        if (!local(value) || value === studio) invalid();
        const lease = registry.lease(id);
        if (!(await matches(lease, value)))
          fault(
            "BRIDGE_UNAVAILABLE",
            "Could not match this server to the selected source.",
            "Use the app’s loopback Vite origin, e.g. http://127.0.0.1:5173.",
          );
        if (closed || selected() !== id) invalid();
        let identity;
        try {
          identity = JSON.parse(await body(value + "/__quil/identity"));
        } catch {
          /* ordinary server */
        }
        if (identity?.instance) {
          if (
            identity.root !== hash(lease.root) ||
            identity.project !== id ||
            identity.studio !== studio ||
            typeof identity.instance !== "string" ||
            !/^[a-f0-9-]{36}$/.test(identity.instance)
          )
            fault(
              "BRIDGE_UNAVAILABLE",
              "The Vite plugin belongs to a different workspace or studio.",
            );
          info.instrumented = true;
          info.bridge = identity.instance;
        }
        if (closed || selected() !== id || !lease.inputsCurrent()) invalid();
        info.origin = value;
        active = { info };
        return info;
      }
      if (action !== "launch") invalid();
      const ticket = review;
      review = undefined;
      if (
        !ticket ||
        ticket.grant !== value ||
        ticket.lease.catalog.id !== id ||
        now() >= ticket.until
      )
        trust();
      const { lease, script } = ticket;
      const plan = viteLaunch(inspect(lease, script));
      const child = fork(new URL("./vite-child.mjs", import.meta.url), [], {
        cwd: lease.root,
        detached: process.platform !== "win32",
        stdio: ["ignore", "ignore", "ignore", "ipc"],
        execArgv: [],
        env: { ...process.env, NODE_OPTIONS: "", NODE_ENV: "development" },
      });
      const a = (active = { info, child });
      try {
        info.origin = await new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(Error("TIMEOUT")), timeout);
          const fail = (reason) => {
            clearTimeout(timer);
            info.phase = "failed";
            reject(Error(reason));
          };
          a.cancel = () => fail("CANCELLED");
          child.once("error", () => fail("RUNTIME_MISSING"));
          child.once("exit", () => {
            if (process.platform !== "win32" && child.pid) {
              try {
                process.kill(-child.pid, "SIGKILL");
              } catch (e) {
                if (e.code !== "ESRCH")
                  process.emitWarning(
                    "Could not clean up a Vite process group.",
                  );
              }
            }
            fail("PREVIEW_FAILED");
          });
          child.on("message", (m) => {
            if (m?.error)
              return fail(
                m.error === "PORT_BUSY" ? "PORT_BUSY" : "PREVIEW_FAILED",
              );
            if (m?.ready && local(m.ready)) {
              clearTimeout(timer);
              resolve(m.ready);
            }
          });
          const send = () => {
            if (
              closed ||
              active !== a ||
              !child.connected ||
              info.phase === "failed"
            )
              return fail("CANCELLED");
            child.send(
              {
                files: bridgeOptions(lease, studio).files,
                project: id,
                session: info.session,
                studio,
                port: plan.port ?? port,
                mode: plan.mode,
                manifest: lease.catalog.manifest,
                workspaceRoot: lease.workspaceRoot,
              },
              (error) => {
                if (error) fail("PREVIEW_FAILED");
              },
            );
          };
          if (process.platform === "win32") {
            a.guard = guardChild(child);
            a.guard.ready.then(send).catch(() => fail("JOB_FAILED"));
          } else send();
        });
        if (closed || a !== active || info.phase !== "running")
          throw Error("CANCELLED");
        return info;
      } catch (e) {
        await stop();
        const code = [
          "PORT_BUSY",
          "TIMEOUT",
          "CANCELLED",
          "RUNTIME_MISSING",
        ].includes(e.message)
          ? e.message
          : "PREVIEW_FAILED";
        fault(
          code,
          code === "PORT_BUSY"
            ? "Preview port is occupied."
            : e.message === "JOB_FAILED"
              ? "Could not isolate Windows child processes. Launch cancelled."
              : "Vite did not start (" + code + ").",
          "Check the project's Vite config and dependencies, then retry.",
        );
      }
    } finally {
      busy = false;
    }
  }
  return {
    handle,
    // Read-only access must not contend with a slow external health probe.
    snapshot(project) {
      if (
        !closed &&
        active?.info.origin &&
        active.info.project === project &&
        selected() === project
      )
        return { ...active.info };
    },
    get running() {
      return Boolean(active);
    },
    async close() {
      closed = true;
      review = undefined;
      await stop();
    },
  };
}

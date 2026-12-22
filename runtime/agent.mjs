import { scenarioTools, scenarioRegistry } from "./scenarios.mjs";
import { inspectionChannel } from "./inspection-channel.mjs";
import { fileURLToPath } from "node:url";
import { coordinator, reject } from "./coordination.mjs";
import { bridgeOptions } from "./vite-bridge.mjs";

export function agentSession(registry, selected, app, studio, options) {
  let project,
    connected = false,
    heartbeat,
    probe;
  const inspections = inspectionChannel();
  const saved = new Map();
  const writes = options.writes === true;
  const changes = coordinator(registry, selected, options);
  const scenarios = scenarioRegistry(changes.lease, options.state);
  const capabilities = {
    mode: writes ? "cooperative" : "observe",
    framework: "react-vite",
    enforced: false,
    protocol: "0.8",
    scenarios: { provider: "offline", reversible: true, maxDefinitions: 64 },
  };
  function reset() {
    inspections.reset();
    saved.clear();
    probe = undefined;
    connected = false;
    project = heartbeat = undefined;
    changes.reset();
  }
  async function call(tool, args) {
    if (tool === "get_capabilities") return capabilities;
    if (tool === "connect") {
      if (!selected()) reject("SELECT_PROJECT_IN_STUDIO");
      if (project !== selected()) reset();
      project = selected();
      const lease = changes.lease();
      const recovery = writes ? changes.recover() : undefined;
      connected = true;
      return { ...capabilities, project, root: lease.root, studio, recovery };
    }
    if (!connected || !project || project !== selected())
      reject("CONNECT_REQUIRED");
    if (Object.hasOwn(scenarioTools, tool)) {
      const result = await scenarios.run(tool, args);
      if (
        !["activate_scenario", "verify_scenario", "reset_scenario"].includes(
          tool,
        )
      )
        return result;
      const current = app.snapshot(project);
      if (!current?.instrumented || current.phase !== "running")
        reject("BRIDGE_UNAVAILABLE");
      return inspections.ask(current.session, tool, undefined, result);
    }
    switch (tool) {
      case "get_selection":
      case "inspect_element":
      case "get_view_context":
      case "highlight_element": {
        if (!app.running) reject("BRIDGE_UNAVAILABLE");
        const current = app.snapshot(project);
        if (!current) reject("BRIDGE_UNAVAILABLE");
        if (!current.instrumented) reject("UNSUPPORTED");
        if (current.phase !== "running") reject("BRIDGE_UNAVAILABLE");
        return inspections.ask(current.session, tool, args.instance);
      }
      case "disconnect":
        reset();
        return { connected: false };
      case "get_context": {
        const l = await changes.refreshedLease();
        const paths = l.authored.slice(
          args.offset ?? 0,
          (args.offset ?? 0) + 100,
        );
        return {
          project,
          manifest: l.catalog.manifest,
          framework: l.catalog.framework,
          files: paths.map((path) => ({ path, ...l.resolve(path) })),
          total: l.authored.length,
          plugin: fileURLToPath(new URL("./vite-bridge.mjs", import.meta.url)),
          options: {
            ...bridgeOptions(l, studio),
            files: paths.map((path) => [path, l.resolve(path).file]),
          },
        };
      }
      case "register_runtime":
        return app.handle("attach", project, args.origin);
      case "get_status":
      case "verify": {
        if (args.appearance && !args.change) reject("CHANGE_REQUIRED");
        if (!app.running)
          return { project, running: false, render: "unverified" };
        const current = await app.handle("recover", project);
        const status = await app.handle("status", current.session);
        const recent =
          status.phase === "running" &&
          status.instrumented &&
          heartbeat?.session === current.session &&
          Date.now() - heartbeat.time < 2500;
        if (tool === "verify" && args.change) {
          const entry = saved.get(args.change);
          if (!entry || !status.instrumented || status.phase !== "running")
            reject("UNVERIFIED");
          const lease = changes.lease();
          await lease.verifyFile(entry.path);
          if (
            lease.resolve(entry.path).revision !== entry.receipt.after.revision
          )
            reject("STALE_REVISION");
          if (args.appearance) {
            if (probe && !probe.result && probe.until > Date.now())
              reject("BUSY");
            probe = {
              request: crypto.randomUUID(),
              session: status.session,
              receipt: { ...entry.receipt, appearance: args.appearance },
              until: Date.now() + 6000,
            };
          }
          if (
            !probe ||
            probe.session !== status.session ||
            probe.receipt.transaction !== args.change
          )
            reject("REQUEST_APPEARANCE");
          const result =
            probe.until < Date.now() ? "expired" : (probe.result ?? "pending");
          return {
            change: args.change,
            result,
            exact:
              result === "confirmed" && recent && heartbeat.state === "live",
          };
        }
        return {
          ...status,
          render: recent ? heartbeat.state : "unverified",
          exact: false,
        };
      }
      case "get_conflicts":
        return { conflicts: [...changes.conflicts] };
      case "begin_change":
      case "submit_patch":
        if (!writes) reject("READ_ONLY");
        if (tool === "begin_change")
          return changes.begin(args.path, args.revision);
        const result = await changes.submit(args.change, args.content);
        saved.set(args.change, result);
        if (saved.size > 64) saved.delete(saved.keys().next().value);
        return result;
      default:
        reject("UNSUPPORTED");
    }
  }
  return {
    call,
    inspections,
    authorizeCase: (id) => scenarios.run("activate_scenario", { id }),
    cases() {
      try {
        return scenarios.list();
      } catch {
        return null;
      }
    },
    reset,
    request(session) {
      if (
        probe &&
        probe.session === session &&
        !probe.result &&
        probe.until > Date.now()
      )
        return { request: probe.request, receipt: probe.receipt };
    },
    answer(session, value) {
      if (
        !probe ||
        session !== probe.session ||
        probe.result ||
        probe.until < Date.now()
      )
        reject("STALE_TARGET");
      if (value === probe.request + ".confirmed") probe.result = "confirmed";
      else if (value === probe.request + ".unverified")
        probe.result = "unverified";
      else reject("STALE_TARGET");
    },
    report(session, state) {
      if (state !== "live" && probe?.result === "confirmed") probe = undefined;
      heartbeat = { session, state, time: Date.now() };
    },
    invalidate() {
      inspections.reset();
      heartbeat = probe = undefined;
    },
  };
}

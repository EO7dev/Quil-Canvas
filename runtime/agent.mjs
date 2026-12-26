import { hybridTools } from "./hybrid.mjs";
import { scenarioTools, scenarioRegistry } from "./scenarios.mjs";
import { layoutTools, layoutArgsValid } from "./layout-tools.mjs";
import { z } from "zod";
import { inspectionChannel } from "./inspection-channel.mjs";
import { supportsNext } from "./next.mjs";
import { runtimeFor } from "./frameworks.mjs";
import { coordinator, reject } from "./coordination.mjs";

export function agentSession(registry, selected, app, studio, options) {
  let project,
    connected = false,
    connectionEpoch = 0,
    heartbeat,
    probe;
  const inspections = inspectionChannel();
  const saved = new Map();
  const writes = options.writes === true;
  const changes = coordinator(registry, selected, { ...options, configurationCurrent: id=>app.configurationCurrent?.(id)??true });
  const scenarios = scenarioRegistry(changes.lease, options.state);
  const enabled = (framework) =>
    !!runtimeFor(framework) &&
    (framework !== "next" || supportsNext(changes.lease()));
  const capabilities = (framework = "unknown") => ({
    mode: writes ? "cooperative" : "observe",
    framework,
    liveAdapter: enabled(framework),
    enforced: false,
    protocol: "0.12",
    ...(options.hybrid?{hybrid:"proposal-only-v1"}:{}),
    scenarios: enabled(framework)
      ? { provider: "offline", reversible: true, maxDefinitions: 64 }
      : null,
  });
  function reset() {
    options.hybrid?.pair(false);
    connectionEpoch++;
    inspections.reset();
    saved.clear();
    probe = undefined;
    connected = false;
    project = heartbeat = undefined;
    changes.reset();
  }
  async function call(tool, args) {
    if (tool === "get_capabilities")
      return capabilities(
        selected() ? changes.lease().catalog.framework : "unknown",
      );
    if (tool === "connect") {
      if (!selected()) reject("SELECT_PROJECT_IN_STUDIO");
      if (project !== selected()) reset();
      project = selected();
      const lease = changes.lease();
      const recovery = writes ? changes.recover() : undefined;
      options.hybrid?.pair(true);
      connected = true;
      return {
        ...capabilities(lease.catalog.framework),
        project,
        root: lease.root,
        studio,
        recovery,
      };
    }
    if (!connected || !project || project !== selected())
      reject("CONNECT_REQUIRED");
    if (options.hybrid && Object.hasOwn(hybridTools,tool)) return options.hybrid.agent(tool,args);
    if (Object.hasOwn(scenarioTools, tool)) {
      if (!["get_state_context","list_scenarios","verify_scenario"].includes(tool))
        options.hybrid?.reset();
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
    if (Object.hasOwn(layoutTools, tool)) {
      const parsed = z.strictObject(layoutTools[tool][1]).safeParse(args);
      if (!parsed.success || !layoutArgsValid(tool,parsed.data)) reject("INVALID_INPUT");
      const current = app.snapshot(project);
      if (!current?.instrumented || current.phase !== "running")
        reject("BRIDGE_UNAVAILABLE");
      const { instance, ...layout } = parsed.data;
      return inspections.ask(current.session, tool, instance, undefined, undefined, layout);
    }
    switch (tool) {
      case "explain_property":
      case "get_edit_scopes":
      case "get_impact":
      case "get_selection":
      case "inspect_element":
      case "get_view_context":
      case "highlight_element": {
        if (!app.running) reject("BRIDGE_UNAVAILABLE");
        const current = app.snapshot(project);
        if (!current) reject("BRIDGE_UNAVAILABLE");
        if (!current.instrumented) reject("UNSUPPORTED");
        if (current.phase !== "running") reject("BRIDGE_UNAVAILABLE");
        const mapping = [
          "explain_property",
          "get_edit_scopes",
          "get_impact",
        ].includes(tool)
          ? { property: args.property, trace: args.trace }
          : undefined;
        if (mapping && tool !== "explain_property" && !mapping.trace)
          reject("INVALID_INPUT");
        if (tool === "get_selection") {
          const owner = project, epoch = connectionEpoch, runtime = current.session;
          return inspections.readSelection(runtime, () => {
            const view = app.snapshot(owner);
            return connected && connectionEpoch === epoch &&
              project === owner && selected() === owner && app.running &&
              view?.instrumented && view.phase === "running" && view.session === runtime;
          });
        }
        return inspections.ask(
          current.session,
          tool,
          args.instance,
          undefined,
          mapping,
        );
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
          ...runtimeFor(l.catalog.framework)?.context(l, studio, paths),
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
    changes,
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
    invalidate(sourceChanged = false) {
      options.hybrid?.reset();
      inspections.reset(sourceChanged === true);
      heartbeat = probe = undefined;
    },
  };
}

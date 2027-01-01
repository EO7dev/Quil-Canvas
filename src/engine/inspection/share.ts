import type {
  InspectionQuery,
  LayoutTool,
  StudioRuntime,
  Property,
  MappingTrace,
  Task,
  SessionId,
  LiveContext,
  LiveObservation,
} from "../../../contracts/Quil-Engine-Contract";
import type { connectFrame } from "../runtime/frame";

// No DOM text, URLs, class names, app-provided state strings or form contents.
export async function share(
  bridge: ReturnType<typeof connectFrame> | null,
  session: SessionId,
  query: InspectionQuery,
  api: StudioRuntime,
  allowHistoryRestore?: (command: string) => boolean,
) {
  const { request, tool, instance } = query;
  const unavailable = { request, error: "BRIDGE_UNAVAILABLE" };
  // Only known frame retirement/readiness is waiting; a lost reply is not.
  const waiting = { request, value: "waiting" };
  const notReady = tool === "command_verify" ? waiting : unavailable;
  if (!bridge?.inspection.available) return notReady;
  const frame = await bridge.current(session);
  if (!frame.ok) return notReady;
  const frameRetired = async () => {
    const current = await bridge.current(session);
    return !current.ok ||
      current.value.document !== frame.value.document ||
      current.value.generation !== frame.value.generation ||
      current.value.viewport !== frame.value.viewport;
  };
  const context = (c: LiveContext) => ({
    document: frame.value.document,
    generation: frame.value.generation,
    layout: c.layout,
    state: c.state,
    routeInstance: c.routeInstance,
    viewport: { width: c.viewport.width, height: c.viewport.height },
  });
  const read = bridge.inspection;
  if (tool === "command_history_target") {
    if (!query.history || !allowHistoryRestore?.(query.history.command))
      return {request,error:"STALE_TARGET"};
    if (!read.commandHistoryTargetAvailable)
      return await frameRetired() ? unavailable : {request,error:"UNSUPPORTED"};
    // Wait for the current generation's authenticated selection intent.
    if (read.historyIntentReady === false) return unavailable;
    const result = await read.restoreHistory(query.history);
    if (!allowHistoryRestore(query.history.command)) return {request,error:"STALE_TARGET"};
    if (await frameRetired()) return unavailable;
    if (!allowHistoryRestore(query.history.command)) return {request,error:"STALE_TARGET"};
    return result.ok ? {request,value:result.value} : {request,error:result.error.code};
  }
  if (["command_capture", "command_preview", "command_verify"].includes(tool) && !read.commandPreviewAvailable)
    return await frameRetired() ? notReady : {request,error:"UNSUPPORTED"};
  // Cleanup and verification belong to the command identity/receipt, so they
  // must still work after the selected element disappears or HMR remounts it.
  if (tool === "command_preview" && query.command) {
    const result = await read.commandPreview(query.command);
    return result.ok ? {request,value:result.value} : {request,error:result.error.code};
  }
  if (tool === "command_verify" && query.check) {
    const result = await read.verifyRender(query.check);
    if (await frameRetired()) return waiting;
    return result.ok ? {request,value:result.value} : {request,error:result.error.code};
  }
  if (
    tool === "activate_scenario" ||
    tool === "verify_scenario" ||
    tool === "reset_scenario"
  ) {
    const result = await read.scenario(tool, query.scenario);
    return result.ok
      ? { request, value: result.value }
      : { request, error: result.error.code };
  }
  if (tool === "get_view_context") {
    const result = await read.context();
    return result.ok
      ? { request, value: context(result.value) }
      : { request, error: result.error.code };
  }
  // The guest layout probe checks the current selection, live instance and
  // scenario, then observes geometry in that same turn. A separate selected()
  // observation duplicates the full layout read and can already be stale.
  if (instance && query.layout && (tool === "get_layout_context" ||
      tool === "get_layout_constraints" || tool === "get_layout_issues")) {
    const result = await read.layout(instance, tool, query.layout);
    if (await frameRetired()) return unavailable;
    return result.ok ? { request, value: result.value } : { request, error: result.error.code };
  }
  const response = await read.selected();
  if (["get_selection", "command_capture"].includes(tool) && await frameRetired())
    return unavailable;
  if (!response.ok) return { request, error: response.error.code };
  const item = response.value;
  if (tool !== "get_selection" && (!item || instance !== item.target.instance))
    return { request, error: "STALE_TARGET" };
  if (tool === "command_capture" && instance) {
    // M07b: the capture property travels with the query. Legacy callers that
    // omit it keep the padding baseline behavior.
    const property = query.layout?.property ?? "padding";
    const result = await read.visual(instance, property);
    if (await frameRetired()) return unavailable;
    return result.ok ? {request,value:result.value} : {request,error:result.error.code};
  }
  if (tool==="visual_preflight"&&query.layout&&instance) {
    const result=await read.visualPreflight(instance,query.layout);
    return result.ok?{request,value:result.value}:{request,error:result.error.code};
  }
  if (query.layout && instance) {
    const result = await read.layout(instance, tool as LayoutTool, query.layout);
    return result.ok
      ? { request, value: result.value }
      : { request, error: result.error.code };
  }
  if (query.mapping && instance) {
    const result = await explain(
      bridge,
      api,
      session,
      instance,
      query.mapping.property,
      undefined,
      query.mapping.trace,
    );
    if (!result.ok) return { request, error: result.error.code };
    const {
      trace,
      ownerId,
      conditional,
      property,
      affected,
      scope,
      coverage,
      editable,
    } = result.value;
    if (query.mapping.trace && query.mapping.trace !== trace)
      return { request, error: "STALE_TARGET" };
    return {
      request,
      value: {
        trace,
        ownerId,
        conditional,
        property,
        affected,
        scope,
        coverage,
        editable,
      },
    };
  }
  if (tool === "highlight_element" && instance) {
    const result = await read.highlight(instance);
    return result.ok
      ? { request, value: true }
      : { request, error: result.error.code };
  }
  function sanitize(v: LiveObservation) {
    const keys = [
      "width",
      "height",
      "font-size",
      "border-radius",
      "padding-top",
      "padding-right",
      "padding-bottom",
      "padding-left",
      "color",
      "background-color",
      "opacity",
      "display",
    ];
    const { x, y, width, height } = v.bounds;
    return {
      instance: v.target.instance,
      site: v.target.site,
      tag: v.tag,
      bounds: { x, y, width, height },
      states: v.states,
      moving: !!v.animated.length,
      identity: v.identity,
      geometry: v.confidence,
      context: context(v.context),
      computed: Object.fromEntries(
        keys
          .filter((k) => v.computed[k] && v.computed[k].length <= 96)
          .map((k) => [k, v.computed[k]]),
      ),
    };
  }
  return { request, value: item ? sanitize(item) : null };
}

export async function explain(
  bridge: ReturnType<typeof connectFrame> | null,
  api: StudioRuntime,
  session: SessionId,
  instance: string,
  property: Property,
  review?: string,
  previous?: string,
): Task<MappingTrace> {
  const stale = {
    ok: false,
    error: {
      module: "mapping",
      code: "STALE_TARGET",
      message: "Selection or render changed.",
      nextAction: "Select again.",
      retryable: true,
    },
  } as const;
  if (!bridge || !api.mapping) return stale;
  const capture = () => bridge.inspection.mapping(instance, property);
  const first = await capture();
  if (!first.ok) return first;
  const result = await api.mapping(
    session,
    JSON.stringify({ proof: first.value, property, review, previous }),
  );
  if (!result.ok) return result;
  const second = await capture();
  if (
    !second.ok ||
    JSON.stringify(first.value) !== JSON.stringify(second.value)
  )
    return stale;
  return result;
}

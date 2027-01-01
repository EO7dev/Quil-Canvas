import { appearance } from "../commands/appearance.mjs";
import type {
  Frame,
  RegisteredCase,
  RenderCheck,
  LayoutTool,
  LayoutQuery,
  LayoutProbeReport,
  ScenarioAction,
  Target,
  LiveObservation as Observation,
  InspectionMode,
  InteractionState,
  InteractionPreview,
  CommandPreviewRequest,
  CommandPreviewResult,
  CommandHistoryTarget,
  InspectionPort,
  LiveContext,
  Box,
  Result,
  Task,
  Code,
} from "../../../contracts/Quil-Engine-Contract";

export interface SelectionIntent {
  document: string;
  epoch: number;
}

// Frame invalidation is not an explicit user action.
export function selectionIntentChanged(
  previous: SelectionIntent | undefined,
  next: SelectionIntent,
  selected: string | null,
) {
  return previous?.document === next.document
    ? previous.epoch !== next.epoch
    : next.epoch !== 0 || selected !== null;
}

export interface Selection {
  intent?: SelectionIntent;
  mode: InspectionMode;
  observation: Observation | null;
  outline: Box | null;
  hover: Box | null;
  highlight: Box | null;
  shields: Box[];
  lost: boolean;
}
export const emptySelection: Selection = {
  mode: "interact",
  observation: null,
  outline: null,
  hover: null,
  highlight: null,
  shields: [],
  lost: false,
};
const id = (x: unknown): x is string =>
  typeof x === "string" &&
  /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const string = (x: unknown) => typeof x === "string" && x.length <= 256;
const list = (x: unknown) =>
  Array.isArray(x) && x.length <= 64 && x.every(string);
const number = (n: unknown) =>
  typeof n === "number" && Number.isFinite(n) && Math.abs(n) < 1e9;
const box = (b: Box) =>
  b &&
  [b.x, b.y, b.width, b.height].every(number) &&
  b.width >= 0 &&
  b.height >= 0;
const optionalBox = (b: Box | null) => b === null || box(b);
const target = (t: Target) =>
  t && id(t.instance) && (t.site === null || id(t.site));
function context(c: LiveContext, route: string) {
  return (
    c &&
    c.routeInstance === route &&
    Number.isSafeInteger(c.layout) &&
    Number.isSafeInteger(c.state) &&
    c.layout >= 0 &&
    c.state >= 0 &&
    number(c.viewport?.width) &&
    c.viewport.width >= 0 &&
    number(c.viewport.height) &&
    c.viewport.height >= 0 &&
    (c.scenario === null || string(c.scenario))
  );
}
const validLayer = (name: unknown) => name === undefined ||
  (typeof name === "string" && /^[A-Za-z][A-Za-z0-9 ._-]{0,39}$/.test(name));
function observed(v: Observation, route: string) {
  return (
    v &&
    target(v.target) &&
    box(v.bounds) &&
    optionalBox(v.cell) &&
    optionalBox(v.parentBounds) &&
    (v.corners === null ||
      (Array.isArray(v.corners) &&
        v.corners.length === 4 &&
        v.corners.every((p) => number(p?.x) && number(p?.y)))) &&
    ["declared", "uncertain", "mounted"].includes(v.identity) &&
    ["exact", "derived", "approximate", "unstable"].includes(v.confidence) &&
    (v.flex === null ||
      (string(v.flex?.direction) &&
        string(v.flex?.wrap) &&
        Number.isSafeInteger(v.flex?.siblings))) &&
    string(v.tag) &&
    (v.text === null || string(v.text)) &&
    (v.parentDisplay === null || string(v.parentDisplay)) &&
    (v.parent === null || id(v.parent)) &&
    context(v.context, route) &&
    list(v.states) &&
    (v.interactionPreview===undefined ||
      (["hover","focus","focus-visible","active","disabled"].includes(v.interactionPreview?.kind) &&
        typeof v.interactionPreview?.authored==="boolean")) &&
    list(v.animated) &&
    list(v.dynamic) &&
    Array.isArray(v.ancestors) &&
    v.ancestors.length <= 24 &&
    validLayer(v.layer) &&
    v.ancestors.every((a) => a && id(a.instance) && string(a.tag) && validLayer(a.layer)) &&
    v.computed &&
    typeof v.computed === "object" &&
    !Array.isArray(v.computed) &&
    Object.keys(v.computed).length <= 80 &&
    Object.entries(v.computed).every(
      ([k, value]) => /^[a-z-]{1,48}$/.test(k) && string(value),
    )
  );
}
function failure(code: Code): Result<never> {
  return {
    ok: false,
    error: {
      module: "inspection",
      code,
      retryable: code !== "INVALID_INPUT",
      message:
        code === "STALE_TARGET"
          ? "The selected element changed."
          : "Inspection failed (" + code + ").",
      nextAction:
        code === "STALE_TARGET"
          ? "Select a current element."
          : code === "INVALID_INPUT"
            ? "Check the mode and viewport coordinates."
            : "Reconnect the instrumented preview and try again.",
    },
  };
}
export function liveInspection(
  port: MessagePort,
  current: () => Frame | undefined,
  route: () => string | undefined,
  notify: (value: Selection) => void,
) {
  let enabled = false,
    commandsEnabled = false,
    historyEnabled = false,
    epoch = "",
    sequence = 0;
  let listenerFailed = false;
  let selectionIntent: number | undefined;
  function publish(value: Selection) {
    try { notify(value); }
    catch {
      listenerFailed = true;
      console.error("Quil inspection listener failed; command results remain available.");
    }
  }
  const previews = new Map<string, {
    doc: string; generation: number; route: string | undefined; routeInstance: string;
    instance: string; property: string; uncertain: boolean;
  }>();
  function abortPreview(command: string) {
    const item = previews.get(command);
    if (!item) return;
    item.uncertain = true;
    port.postMessage({
      kind: "command-preview", request: crypto.randomUUID(),
      doc: item.doc, generation: item.generation, route: item.route,
      routeInstance: item.routeInstance, preview: { action: "cancel", command },
    });
  }
  const pending = new Map<
    string,
    { cancel: () => void; receive: (m: MessageEvent["data"]) => void }
  >();
  function bind(v: Observation, frame: Frame): Observation {
    return { ...v, target: { ...v.target, frame: { ...frame } } };
  }
  function valid(f: Frame | undefined): f is Frame {
    const a = current();
    return (
      !!a &&
      !!f &&
      a.document === f.document &&
      a.session === f.session &&
      a.project === f.project &&
      a.viewport === f.viewport &&
      a.generation === f.generation
    );
  }
  function request<T>(
    action: string,
    fields: Record<string, unknown> = {},
  ): Task<T> {
    const frame = current();
    if (!enabled) return Promise.resolve(failure("UNSUPPORTED"));
    if (!frame || !epoch) return Promise.resolve(failure("STALE_TARGET"));
    if (pending.size >= 16) return Promise.resolve(failure("BUSY"));
    const request = crypto.randomUUID();
    return new Promise((resolve) => {
      const finish = (r: Result<T>) => {
        pending.delete(request);
        clearTimeout(timer);
        resolve(r);
      };
      // Activation includes a bounded rollback on missing evidence.
      const scenario = action === "activate_scenario" || action === "reset_scenario";
      const timer = setTimeout(() => finish(failure("TIMEOUT")), scenario ? 3500 : action==="globals"&&["preview","discard","finish"].includes((fields.input as {op?:string})?.op??"")?4000:1000);
      pending.set(request, {
        cancel: () => finish(failure("STALE_TARGET")),
        receive(m) {
          if (
            !valid(frame) ||
            m.generation !== frame.generation ||
            m.routeInstance !== epoch
          )
            return finish(failure("STALE_TARGET"));
          if (m.error)
            return finish(
              failure(
                [
                  "RESET_FAILED",
                  "UNVERIFIED",
                  "UNSAFE_LAYOUT",
                  "STALE_REVISION",
                  "WRONG_ROUTE",
                  "BUSY",
                  "UNMAPPED",
                  "AMBIGUOUS_SOURCE",
                  "DYNAMIC_SOURCE",
                ].includes(m.error)
                  ? m.error
                  : m.error === "UNSUPPORTED"
                    ? "UNSUPPORTED"
                    : m.error === "INVALID_INPUT"
                      ? "INVALID_INPUT"
                      : "STALE_TARGET",
              ),
            );
          const v = m.value;
          const ok = (value: unknown) =>
            finish({ ok: true, value: value as T });
          if (action === "command-preview") {
            const intent = fields.preview as CommandPreviewRequest;
            if (!v || v.command !== intent.command || v.action !== intent.action)
              return finish(failure("BRIDGE_UNAVAILABLE"));
            const keys = {
              begin: intent.action === "begin" && intent.property === undefined ? "action,command,instance,proof,value" : "action,command,instance,proof,property,value",
              update: "action,command,instance,sequence,value",
              finish: "action,command,instance,proof,sequence,value",
              cancel: "action,command",
            };
            if (Object.keys(v).sort().join() !== keys[intent.action])
              return finish(failure("BRIDGE_UNAVAILABLE"));
            if (
              intent.action === "begin" &&
              (v as { property?: string }).property !== intent.property
            )
              return finish(failure("BRIDGE_UNAVAILABLE"));
            if (intent.action === "cancel") return ok(v);
            const expected = intent.action === "begin" ? intent.instance : previews.get(intent.command)?.instance;
            const property = intent.action === "begin" ? intent.property ?? "padding" : previews.get(intent.command)?.property;
            if (!id(v.instance) || v.instance !== expected || !property ||
                !appearance.validCommandValue(property,v.value) ||
                (intent.action !== "begin" && v.sequence !== intent.sequence) ||
                (intent.action === "update" && v.value !== intent.value))
              return finish(failure("BRIDGE_UNAVAILABLE"));
            if (intent.action === "update") return ok(v);
            if (v.proof?.instance !== v.instance || v.proof.routeInstance !== epoch || !id(v.proof.target?.site) ||
                !property || (v.proof.property ?? "padding") !== property)
              return finish(failure("BRIDGE_UNAVAILABLE"));
            return ok({ ...v, proof: { ...v.proof, generation: frame.generation, document: frame.document } });
          }
          if (
            action === "render-check" &&
            ["waiting", "checked", "matched", "inactive", "different"].includes(v)
          )
            return ok(v);
          if (
            action === "configure" &&
            [
              "idle",
              "reset failed",
              "verified",
              "unverified",
              "activating",
              "restoring",
            ].includes(v)
          )
            return ok(v);
          if (
            action === "layout-probe" &&
            v?.instance === fields.instance && v.routeInstance === epoch &&
            v.tool === fields.tool && v.sourceEditable === false &&
            v.coverage === "mounted-only" && Array.isArray(v.constraints) &&
            v.constraints.length <= 4 && v.constraints.length > 0
          ) return ok(v);
          if (
            action === "visual-preflight" &&
            v?.proof?.instance===fields.instance &&
            v.proof.routeInstance===epoch && id(v.proof.target?.site) &&
            (v.proof.property === undefined || v.proof.property === (fields.layout as LayoutQuery).property) &&
            v.report?.instance===fields.instance && v.report.routeInstance===epoch &&
            typeof v.snapshot==="string" && v.snapshot.length<=120000 &&
            Array.isArray(v.dependencies)&&v.dependencies.length<=512
          ) return ok({...v,proof:{...v.proof,generation:frame.generation,document:frame.document}});
          if (
            action === "visual" &&
            v?.instance === fields.instance &&
            v.routeInstance === epoch &&
            (v.property === undefined || v.property === fields.property) &&
            id(v.target?.site)
          )
            return ok({
              ...v,
              generation: frame.generation,
              document: frame.document,
            });
          if (action === "history-target") {
            if (fields.intent !== selectionIntent)
              return finish(failure("STALE_TARGET"));
            const expected = fields.history as CommandHistoryTarget;
            const sameRef = (a: {file: string; revision: string; site: string} | null | undefined,
              b: CommandHistoryTarget["parent"]) => a === null || b === null ? a === b :
              !!a && a.file === b.file && a.revision === b.revision && a.site === b.site;
            if (!v || !id(v.instance) || v.routeInstance !== epoch ||
                !sameRef(v.target, expected.target) || !sameRef(v.parent, expected.parent) ||
                v.tag !== expected.tag || v.external !== expected.external ||
                v.index !== expected.index || v.siblings !== expected.siblings ||
                v.count !== expected.count || v.parentCount !== expected.parentCount ||
                v.current !== appearance.commandCurrent(expected.property??"padding",expected.value) || (v.property ?? "padding") !== (expected.property ?? "padding") || v.activation || v.interactionPreview)
              return finish(failure("BRIDGE_UNAVAILABLE"));
            return ok({ ...v, generation: frame.generation, document: frame.document });
          }
          if (
            action === "mapping" &&
            v?.data?.instance === fields.instance &&
            v?.data?.site &&
            v.context?.routeInstance === epoch
          )
            return ok({
              ...v,
              generation: frame.generation,
              document: frame.document,
            });
          if(action==="interaction-preview" &&
            (fields.state==="clear"?v===null:v?.kind===fields.state&&typeof v.authored==="boolean"))
            return ok(v);
          if(action==="globals" && v?.protocol==="globals-v1")return ok(v);
          if(action==="transport" && v?.protocol==="transport-v1" &&
            Number.isSafeInteger(v.epoch) && ["idle","playing","paused","finished"].includes(v.state))
            return ok(v);
          if (action === "motion" && ["paused", "resumed"].includes(v))
            return ok(v);
          if (
            (action === "activate_scenario" || action === "verify_scenario") &&
            v === "verified"
          )
            return ok(v);
          if (action === "reset_scenario" && v === "restored") return ok(v);
          if (action === "point" && target(v))
            return ok({ ...v, frame: { ...frame } });
          if (action === "context" && context(v, epoch)) return ok(v);
          if (
            (action === "selected" || action === "inspect") &&
            observed(v, epoch) &&
            (action === "selected" ||
              (v.target.instance === fields.instance &&
                v.target.site === fields.site))
          )
            return ok(bind(v, frame));
          if (
            v === null &&
            ["mode", "pick", "point", "selected", "select", "highlight"].includes(
              action,
            )
          )
            return ok(
              action === "point" || action === "selected" ? null : undefined,
            );
          finish(failure("BRIDGE_UNAVAILABLE"));
        },
      });
      port.postMessage({
        ...(action === "command-preview"
          ? { kind: "command-preview", preview: fields.preview }
          : { kind: "inspection", action, ...fields }),
        request,
        doc: frame.document,
        generation: frame.generation,
        route: route(),
        routeInstance: epoch,
      });
    });
  }
  const api: InspectionPort = {
    mode(session, mode) {
      if (mode !== "edit" && mode !== "interact")
        return Promise.resolve(failure("INVALID_INPUT"));
      if (!session || current()?.session !== session)
        return Promise.resolve(failure("STALE_TARGET"));
      return request("mode", { mode });
    },
    hitTest(frame, point) {
      if (!number(point?.x) || !number(point?.y))
        return Promise.resolve(failure("INVALID_INPUT"));
      if (!valid(frame)) return Promise.resolve(failure("STALE_TARGET"));
      return request("point", { x: point.x, y: point.y });
    },
    inspect(t) {
      if (!target(t) || !valid(t.frame))
        return Promise.resolve(failure("STALE_TARGET"));
      return request("inspect", { instance: t.instance, site: t.site });
    },
  };
  return {
    ...api,
    globals:(input:Record<string,unknown>)=>request<unknown>("globals",{input}),
    verifyRender: (check: RenderCheck) =>
      request<string>("render-check", { check }),
    layout: (instance: string, tool: LayoutTool, layout: LayoutQuery) =>
      request<LayoutProbeReport>("layout-probe", { instance, tool, layout }),
    visualPreflight:(instance:string,layout:LayoutQuery)=>
      request<unknown>("visual-preflight",{instance,layout}),
    visual: (instance: string, property: string) =>
      request<unknown>("visual", { instance, property }),
    mapping: (instance: string, property: string) =>
      request<unknown>("mapping", { instance, property }),
    restoreHistory(history: CommandHistoryTarget): Task<unknown> {
      if (!enabled || !historyEnabled) return Promise.resolve(failure("UNSUPPORTED"));
      const exact = (value: unknown, keys: string) => value && typeof value === "object" &&
        !Array.isArray(value) && Object.keys(value).sort().join() === keys;
      const ref = (value: CommandHistoryTarget["target"] | null | undefined) =>
        !!value && exact(value, "file,revision,site") && id(value.file) && id(value.site) &&
        typeof value.revision === "string" && /^[a-f0-9]{64}$/.test(value.revision);
      const integer = (value: number, min: number) => Number.isSafeInteger(value) && value >= min;
      const properties = ["width", "height", "padding", "border-radius","padding-top","padding-right","padding-bottom","padding-left","padding-inline","padding-block","gap","row-gap","column-gap",...appearance.commandProperties];
      // Legacy padding targets omit the property; M07b records name it.
      const keys = history.property === undefined
        ? "command,count,external,index,parent,parentCount,siblings,tag,target,value"
        : "command,count,external,index,parent,parentCount,property,siblings,tag,target,value";
      if (!exact(history, keys) ||
          !id(history.command) || !ref(history.target) || (history.parent !== null && !ref(history.parent)) ||
          typeof history.tag !== "string" || !/^[a-zA-Z][\w-]{0,63}$/.test(history.tag) ||
          typeof history.external !== "boolean" || !integer(history.index, 0) ||
          !integer(history.siblings, 1) || history.index >= history.siblings ||
          !integer(history.parentCount, 0) || !integer(history.count, 1) ||
          !appearance.validCommandValue(history.property??"padding",history.value) ||
          (history.property !== undefined && !properties.includes(history.property)))
        return Promise.resolve(failure("INVALID_INPUT"));
      // The first current-generation selection packet supplies this epoch.
      // Capability negotiation alone is not evidence of current user intent.
      if (selectionIntent === undefined) return Promise.resolve(failure("STALE_TARGET"));
      return request<unknown>("history-target", { history, intent: selectionIntent });
    },
    configure: (cases: RegisteredCase[]) =>
      request<string>("configure", { cases }),
    scenario: (action: ScenarioAction, scenario?: RegisteredCase) =>
      request<string>(action, { scenario }),
    transport: (instance:string,input:Record<string,unknown>) =>
      request<Record<string,unknown>>("transport",{instance,input}),
    motion: (instance: string) => request<string>("motion", { instance }),
    interaction:(instance:string,state:InteractionState|"clear")=>
      request<InteractionPreview|null>("interaction-preview",{instance,state}),
    async commandPreview(preview: CommandPreviewRequest): Task<CommandPreviewResult> {
      if (!enabled || !commandsEnabled) return failure("UNSUPPORTED");
      const keys = {
        begin: preview?.action === "begin" && preview.property === undefined ? "action,command,instance" : "action,command,instance,property", update: "action,command,sequence,value",
        finish: "action,command,sequence", cancel: "action,command",
      };
      const properties = ["width", "height", "padding", "border-radius","padding-top","padding-right","padding-bottom","padding-left","padding-inline","padding-block","gap","row-gap","column-gap",...appearance.commandProperties];
      if (!preview || !id(preview.command) || Object.keys(preview).sort().join() !== keys[preview.action] ||
          (preview.action === "begin" &&
            (!id(preview.instance) || !properties.includes(preview.property ?? "padding"))) ||
          ((preview.action === "update" || preview.action === "finish") &&
            (!Number.isSafeInteger(preview.sequence) || preview.sequence < (preview.action === "update" ? 1 : 0))) ||
          (preview.action === "update" && (previews.has(preview.command)?!appearance.validCommandValue(previews.get(preview.command)!.property,preview.value):!appearance.anyTyped(preview.value)&&!appearance.validCommandValue("padding",preview.value))))
        return failure("INVALID_INPUT");
      const frame = current();
      if (!frame || !epoch) return failure("STALE_TARGET");
      if (preview.action === "begin") {
        if (previews.size) return failure("BUSY");
        previews.set(preview.command, { doc: frame.document, generation: frame.generation,
          route: route(), routeInstance: epoch, instance: preview.instance, property: preview.property ?? "padding", uncertain: false });
      } else if (preview.action !== "cancel") {
        const active = previews.get(preview.command);
        if (!active) return failure("STALE_TARGET");
        if (active.uncertain) return failure("UNVERIFIED");
      }
      const result = await request<CommandPreviewResult>("command-preview", { preview });
      if (result.ok) {
        if (preview.action === "finish" || preview.action === "cancel") previews.delete(preview.command);
      } else if (["TIMEOUT", "BRIDGE_UNAVAILABLE"].includes(result.error.code)) {
        // A lost acknowledgement is not evidence that the override vanished.
        // Retain recovery state until an explicit cancel is acknowledged.
        abortPreview(preview.command);
      } else if (preview.action === "begin") previews.delete(preview.command);
      return result;
    },
    pick: (x: number, y: number) => request<void>("pick", {x,y}),
    select: (instance: string | null) => request<void>("select", { instance }),
    highlight: (instance: string) => request<void>("highlight", { instance }),
    selected: () => request<Observation | null>("selected"),
    context: () => request<LiveContext>("context"),
    enable(value: boolean, commands = false, history = false) {
      enabled = value;
      commandsEnabled = commands;
      historyEnabled = history;
    },
    get available() {
      return enabled && !!epoch && !!current();
    },
    get commandPreviewAvailable() {
      return enabled && commandsEnabled && !!epoch && !!current();
    },
    get commandHistoryTargetAvailable() {
      return enabled && historyEnabled && !!epoch && !!current();
    },
    get historyIntentReady() {
      return selectionIntent !== undefined && !!epoch && !!current();
    },
    get listenerFailed() { return listenerFailed; },
    sync(frame: Frame, location: string, instance: string) {
      if (!enabled || !id(instance)) return;
      epoch = instance;
      selectionIntent = undefined;
      port.postMessage({
        kind: "sync",
        doc: frame.document,
        generation: frame.generation,
        route: location,
      });
    },
    invalidate() {
      for (const command of previews.keys()) abortPreview(command);
      previews.clear();
      epoch = "";
      selectionIntent = undefined;
      for (const job of pending.values()) job.cancel();
      publish(emptySelection);
    },
    receive(m: MessageEvent["data"]) {
      if (!enabled) return;
      if (m.kind === "inspected") {
        pending.get(m.request)?.receive(m);
        return;
      }
      const frame = current();
      if (
        !frame ||
        m.kind !== "selection" ||
        m.generation !== frame.generation ||
        m.routeInstance !== epoch ||
        !Number.isSafeInteger(m.sequence) ||
        m.sequence <= sequence ||
        (m.intent !== undefined &&
          (!Number.isSafeInteger(m.intent) || m.intent < 0 ||
            (selectionIntent !== undefined && m.intent < selectionIntent))) ||
        !["edit", "interact"].includes(m.mode) ||
        (m.shields !== undefined &&
          (!Array.isArray(m.shields) ||
            m.shields.length > 64 ||
            !m.shields.every(box))) ||
        typeof m.lost !== "boolean" ||
        ![m.outline, m.hover, m.highlight].every(optionalBox) ||
        (m.observation !== null && !observed(m.observation, epoch))
      )
        return;
      sequence = m.sequence;
      selectionIntent = historyEnabled ? m.intent : undefined;
      publish({
        ...(selectionIntent === undefined ? {} : {
          intent: { document: frame.document, epoch: selectionIntent },
        }),
        mode: m.mode,
        shields: m.shields ?? [],
        observation: m.observation ? bind(m.observation, frame) : null,
        outline: m.outline,
        hover: m.hover,
        highlight: m.highlight,
        lost: m.lost,
      });
    },
  };
}
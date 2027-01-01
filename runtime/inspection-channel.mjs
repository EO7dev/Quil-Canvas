import { z } from "zod";
import { appearance } from "../src/engine/commands/appearance.mjs";
import { projectedControls } from "./visual.mjs";
import { commandPropertySchema,commandValueSchema,pageRenderCheck,pageProperty } from "../src/engine/commands/protocol.mjs";
import { SIZE_PROPERTIES,isGap } from "../src/engine/commands/spacing.mjs";
import { layoutTools, layoutReport, matchesLayout } from "./layout-tools.mjs";
import { visualPreflightSchema, matchesVisualPreflight, matchesCommandProperty } from "./visual.mjs";
import { reject } from "./coordination.mjs";

const dimension = z.number().finite().min(0).max(1e9);
const context = z.strictObject({
  layout: z.number().int().nonnegative(),
  state: z.number().int().nonnegative(),
  routeInstance: z.uuid(),
  document: z.uuid(),
  generation: z.number().int().positive(),
  viewport: z.strictObject({ width: dimension, height: dimension }),
});
const selection = z.strictObject({
  instance: z.uuid(),
  site: z.uuid().nullable(),
  tag: z.string().regex(/^[a-zA-Z][\w-]{0,63}$/),
  context,
  bounds: z.strictObject({
    x: z.number(),
    y: z.number(),
    width: dimension,
    height: dimension,
  }),
  states: z
    .array(
      z.enum([
        "hover",
        "focus",
        "focus-visible",
        "focus-within",
        "active",
        "checked",
        "disabled",
        "invalid",
        "open",
        "aria-busy",
        "aria-expanded",
        "aria-selected",
        "aria-pressed",
        "aria-disabled",
        "aria-invalid",
        "dialog",
        "busy",
        "loading",
        "empty",
        "error",
        "success",
        "ready",
      ]),
    )
    .max(32),
  moving: z.boolean(),
  identity: z.enum(["mounted", "uncertain", "declared"]),
  geometry: z.enum(["exact", "derived", "unstable", "approximate"]),
  computed: z.partialRecord(
    z.enum([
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
    ]),
    z
      .string()
      .max(96)
      .regex(/^[\w .,%()/-]+$/),
  ),
});
const trace = z.strictObject({
  ownerId: z.string().regex(/^[a-f0-9]{64}$/),
  conditional: z.boolean(),
  trace: z.string().regex(/^[a-f0-9]{64}$/),
  property: z.enum([
    "width",
    "height",
    "border-radius",
    "padding",
    "justify-self",
    "text",
  ]),
  scope: z.enum(["mounted", "shared"]),
  affected: z.int().positive(),
  coverage: z.literal("mounted-only"),
  editable: z.literal(false),
});
const commandId = z.uuid();
const commandSequence = z.int().min(0).max(Number.MAX_SAFE_INTEGER);
const commandValue = commandValueSchema;
const commandProperty = commandPropertySchema;
const historyRef = z.strictObject({file:commandId,site:commandId,revision:z.string().regex(/^[a-f0-9]{64}$/)});
export const commandHistoryTargetSchema = z.strictObject({
  command:commandId,target:historyRef,parent:historyRef.nullable(),
  tag:z.string().regex(/^[a-zA-Z][\w-]{0,63}$/),external:z.boolean(),
  index:commandSequence,siblings:commandSequence.positive(),
  parentCount:commandSequence,count:commandSequence.positive(),value:commandValue,
  // Legacy padding history targets omit the property; M07b records name it.
  property:commandProperty.optional(),
}).refine(value=>value.index<value.siblings&&appearance.validCommandValue(value.property??"padding",value.value));
export const commandPreviewRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({action:z.literal("begin"),command:commandId,instance:commandId,property:commandProperty}),
  z.strictObject({action:z.literal("update"),command:commandId,sequence:commandSequence.positive(),value:commandValue}),
  z.strictObject({action:z.literal("finish"),command:commandId,sequence:commandSequence}),
  z.strictObject({action:z.literal("cancel"),command:commandId}),
]);
const commandPreviewResult = z.discriminatedUnion("action", [
  z.strictObject({action:z.literal("begin"),command:commandId,instance:commandId,property:commandProperty,value:commandValue,proof:visualPreflightSchema.shape.proof}),
  z.strictObject({action:z.literal("update"),command:commandId,instance:commandId,sequence:commandSequence.positive(),value:commandValue}),
  z.strictObject({action:z.literal("finish"),command:commandId,instance:commandId,sequence:commandSequence,value:commandValue,proof:visualPreflightSchema.shape.proof}),
  z.strictObject({action:z.literal("cancel"),command:commandId}),
]);
const commandRenderCheck = z.strictObject({
  controls:projectedControls.extend({
    document:commandId,routeInstance:commandId,
    dependencies:visualPreflightSchema.shape.dependencies,
  }).optional(),
  site:commandId,file:commandId,revision:z.string().regex(/^[a-f0-9]{64}$/),
  external:z.boolean(),tag:z.string().regex(/^[a-zA-Z][\w-]{0,63}$/),
  context:z.strictObject({kind:z.literal("base")}),property:commandProperty,
  value:commandValue,strategy:z.literal("fixed").optional(),
  expectedMeasured:dimension.optional(),interactionPreview:z.boolean().optional(),
  viewport:z.strictObject({width:dimension,height:dimension}).optional(),
  gapOwner:z.strictObject({kind:z.enum(["flex","grid"]),children:z.int().min(2).max(64)}).optional(),
  page:pageRenderCheck.optional(),
}).refine(v=>isGap(v.property)===!!v.gapOwner&&appearance.validCommandValue(v.property,v.value)&&(!v.page||pageProperty(v.property)&&!v.external));
function matchesCommandPreview(value, query) {
  const request = query.command;
  return value.command === request.command && value.action === request.action &&
    (!request.instance || value.instance === request.instance) &&
    (request.sequence === undefined || value.sequence === request.sequence) &&
    (request.value === undefined || value.value === request.value) &&
    (request.action !== "begin" || value.property === request.property&&appearance.validCommandValue(request.property,value.value)) &&
    (!value.proof || (value.proof.instance === value.instance && appearance.validCommandValue(value.proof.property??"padding",value.value) &&
      (request.action !== "begin" || matchesCommandProperty(value.proof, request.property ?? "padding"))));
}
function matchesCommandHistory(value, query) {
  const expected = query.history;
  const sameRef = (a,b) => a === null || b === null ? a === b :
    a.file === b.file && a.site === b.site && a.revision === b.revision;
  return sameRef(value.target,expected.target) && sameRef(value.parent,expected.parent) &&
    ["tag","external","index","siblings","parentCount","count"].every(key=>value[key]===expected[key]) &&
    value.current === appearance.commandCurrent(expected.property??"padding",expected.value) && matchesCommandProperty(value, expected.property ?? "padding");
}
const tools = {
  command_history_target:visualPreflightSchema.shape.proof,
  command_capture:visualPreflightSchema.shape.proof,
  command_preview:commandPreviewResult,
  command_verify:z.enum(["checked","matched","different","inactive","waiting"]),
  visual_preflight:visualPreflightSchema,
  ...Object.fromEntries(Object.keys(layoutTools).map(name => [name, layoutReport])),
  explain_property: trace,
  get_edit_scopes: trace,
  get_impact: trace,
  activate_scenario: z.literal("verified"),
  verify_scenario: z.literal("verified"),
  reset_scenario: z.literal("restored"),
  get_selection: selection.nullable(),
  inspect_element: selection,
  get_view_context: context,
  highlight_element: z.literal(true),
};
// One outstanding query with a unique reply token. A waiting browser poll
// does not take the mutation lock or block runtime status and shutdown.
export function inspectionChannel() {
  let poll, job, resetting = false;
  const commands = [];
  const retired = new Map();
  function nextCommand() {
    if (job || resetting || !commands.length) return;
    const next = commands.shift();
    clearTimeout(next.timer);
    try { ask(...next.args).then(next.resolve, next.fail); }
    catch (error) { next.fail(error); nextCommand(); }
  }
  function dispatch() {
    if (job && !job.sent && poll?.session === job.session) {
      job.sent = true;
      poll.finish(job.query);
    }
  }
  // A filesystem notification retires every outstanding proof just as a
  // hard reset does. Mark its cause internally so fresh, read-only queries
  // can distinguish it from a user/target refusal or a lost browser reply.
  function reset(sourceChanged = false) {
    const sourceInvalidated = sourceChanged === true;
    resetting = true;
    for (const next of commands.splice(0)) {
      clearTimeout(next.timer);
      next.fail(Object.assign(Error("STALE_TARGET"), {
        reason:"STALE_TARGET", sourceInvalidated,
      }));
    }
    if (sourceInvalidated && job?.sent) {
      if (retired.size >= 32) retired.delete(retired.keys().next().value);
      retired.set(job.query.request, job.session);
    } else if (!sourceInvalidated) retired.clear();
    job?.finish("STALE_TARGET", undefined, sourceInvalidated);
    poll?.finish(null);
    resetting = false;
  }
  async function readSelection(session, stillCurrent) {
    const deadline = performance.now() + 2000;
    for (let attempt = 0; ; attempt++) {
      if (!stillCurrent()) reject("STALE_TARGET");
      try {
        const value = await ask(session, "get_selection");
        if (!stillCurrent()) reject("STALE_TARGET");
        return value;
      } catch (error) {
        // This query asks for the current selection, not an earlier mount.
        // Never retry target-bound inspection, mapping, writes or a hard reset.
        if (!error?.sourceInvalidated || !stillCurrent() ||
            attempt >= 7 || performance.now() >= deadline) throw error;
        await new Promise(resolve => setTimeout(resolve, 50));
        if (performance.now() >= deadline) throw error;
      }
    }
  }
  // Existing read callers retain their bounded BUSY semantics. A command
  // waits for an already dispatched read instead of mistaking contention for
  // a failed preview/restoration. Once queued it gets the next channel slot.
  function askCommand(...args) {
    if (commands.length >= 8) reject("BUSY");
    return new Promise((resolve, fail) => {
      const next = {args,resolve,fail};
      next.timer = setTimeout(() => {
        const index = commands.indexOf(next);
        if (index < 0) return;
        commands.splice(index,1);
        fail(Object.assign(Error("TIMEOUT"), {reason:"TIMEOUT"}));
      },5000);
      commands.push(next);
      nextCommand();
    });
  }
  function ask(session, tool, instance, scenario, mapping, layout, command, check, history) {
    if (!Object.hasOwn(tools, tool)) reject("UNSUPPORTED");
    if(Object.hasOwn(layoutTools,tool)&&appearance.isText(layout?.property))reject("INVALID_INPUT");
    if (tool === "command_preview") {
      const parsed = commandPreviewRequestSchema.safeParse(command);
      if (!parsed.success) reject("INVALID_INPUT");
      command = parsed.data;
    }
    if (tool === "command_capture" && (!commandId.safeParse(instance).success ||
      (layout !== undefined && (!layout || Object.keys(layout).join() !== "property" ||
        !commandProperty.safeParse(layout.property).success)))) reject("INVALID_INPUT");
    if (tool === "command_verify") {
      const parsed = commandRenderCheck.safeParse(check);
      if (!parsed.success) reject("INVALID_INPUT");
      check = parsed.data;
    }
    if (tool === "command_history_target") {
      const parsed = commandHistoryTargetSchema.safeParse(history);
      if (!parsed.success) reject("INVALID_INPUT");
      history = parsed.data;
    }
    if (job) reject("BUSY");
    const query = {
      request: crypto.randomUUID(),
      tool,
      instance,
      scenario,
      mapping,
      layout,
      command,
      check,
      history,
    };
    return new Promise((resolve, fail) => {
      const timer = setTimeout(() => finish("BRIDGE_UNAVAILABLE"), tool === "activate_scenario" || tool === "reset_scenario" ? 4500 : 2200);
      function finish(code, value, sourceInvalidated = false) {
        clearTimeout(timer);
        job = undefined;
        if (code) fail(Object.assign(Error(code), { reason: code, sourceInvalidated }));
        else resolve(value);
        nextCommand();
      }
      job = { query, session, finish, sent: false };
      dispatch();
    });
  }
  async function exchange(session, payload) {
    if (payload === "poll") {
      if (poll) poll.finish(null);
      return new Promise((resolve) => {
        const timer = setTimeout(() => finish(null), 3000);
        function finish(value) {
          clearTimeout(timer);
          poll = undefined;
          resolve(value);
        }
        poll = { session, finish };
        dispatch();
      });
    }
    // Reserve the next read only after consuming a matching layout reply.
    const combined = typeof payload === "string" && payload.startsWith("poll:{");
    const reply = JSON.parse(combined ? payload.slice(5) : payload);
    // The watcher already rejected this read. Discard its late response once,
    // without evaluating the payload or touching the current request.
    if (retired.has(reply?.request) && retired.get(reply.request) === session) {
      retired.delete(reply.request);
      throw Object.assign(Error("STALE_TARGET"),{reason:"STALE_TARGET",retired:true});
    }
    if (
      !job ||
      !job.sent ||
      job.session !== session ||
      reply?.request !== job.query.request
    )
      reject("STALE_TARGET");
    if (combined && !Object.hasOwn(layoutTools, job.query.tool)) reject("INVALID_INPUT");
    if (
      [
        "UNMAPPED",
        "AMBIGUOUS_SOURCE",
        "DYNAMIC_SOURCE",
        "STALE_REVISION",
        "INVALID_INPUT",
        "STALE_TARGET",
        "BRIDGE_UNAVAILABLE",
        "UNSUPPORTED",
        "TIMEOUT",
        "RESET_FAILED",
        "UNVERIFIED",
        "UNSAFE_LAYOUT",
        "WRONG_ROUTE",
        "BUSY",
        "ID_REUSED",
      ].includes(reply.error)
    )
      job.finish(reply.error);
    else {
      const parsed = tools[job.query.tool].safeParse(reply.value);
      if (
        !parsed.success ||
        (job.query.tool==="command_capture"&&(parsed.data.instance!==job.query.instance ||
          !matchesCommandProperty(parsed.data, job.query.layout?.property ?? "padding"))) ||
        (job.query.tool==="command_preview"&&!matchesCommandPreview(parsed.data,job.query)) ||
        (job.query.tool==="command_history_target"&&!matchesCommandHistory(parsed.data,job.query)) ||
        (job.query.tool==="visual_preflight"&&!matchesVisualPreflight(parsed.data,job.query)) ||
        (Object.hasOwn(layoutTools, job.query.tool) && !matchesLayout(parsed.data, job.query)) ||
        (job.query.mapping &&
          (parsed.data.property !== job.query.mapping.property ||
            (job.query.mapping.trace &&
              parsed.data.trace !== job.query.mapping.trace))) ||
        (job.query.tool === "inspect_element" &&
          parsed.data.instance !== job.query.instance)
      )
        job.finish("BRIDGE_UNAVAILABLE");
      else job.finish(null, parsed.data);
    }
    return combined ? exchange(session, "poll") : null;
  }
  return { ask, askCommand, readSelection, reset, exchange };
}

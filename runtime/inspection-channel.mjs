import { z } from "zod";
import { layoutTools, layoutReport, matchesLayout } from "./layout-tools.mjs";
import { visualPreflightSchema, matchesVisualPreflight } from "./visual.mjs";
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
const tools = {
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
  let poll, job;
  function dispatch() {
    if (job && !job.sent && poll?.session === job.session) {
      job.sent = true;
      poll.finish(job.query);
    }
  }
  function reset() {
    job?.finish("STALE_TARGET");
    poll?.finish(null);
  }
  function ask(session, tool, instance, scenario, mapping, layout) {
    if (!Object.hasOwn(tools, tool)) reject("UNSUPPORTED");
    if (job) reject("BUSY");
    const query = {
      request: crypto.randomUUID(),
      tool,
      instance,
      scenario,
      mapping,
      layout,
    };
    return new Promise((resolve, fail) => {
      const timer = setTimeout(() => finish("BRIDGE_UNAVAILABLE"), 2200);
      function finish(code, value) {
        clearTimeout(timer);
        job = undefined;
        if (code) fail(Object.assign(Error(code), { reason: code }));
        else resolve(value);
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
    const reply = JSON.parse(payload);
    if (
      !job ||
      !job.sent ||
      job.session !== session ||
      reply?.request !== job.query.request
    )
      reject("STALE_TARGET");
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
      ].includes(reply.error)
    )
      job.finish(reply.error);
    else {
      const parsed = tools[job.query.tool].safeParse(reply.value);
      if (
        !parsed.success ||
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
    return null;
  }
  return { ask, reset, exchange };
}

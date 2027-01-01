import type {
  SessionId,
  StudioRuntime,
  Task,
} from "../../../contracts/Quil-Engine-Contract";
import { motionKernel } from "../../../runtime/studio-motion.mjs";
import { z } from "zod";
const kernel = motionKernel();
export const motionTools = kernel;
type Scope = "site" | "definition" | "variant" | "token";
export type SourceEdit = {
  id: string;
  scope: Scope;
  action:
    | "swap"
    | "choice"
    | "set"
    | "class"
    | "classes"
    | "channel"
    | "recipe"
    | "range"
    | "add"
    | "remove";
  key?: string;
  path?: string[];
  value?: unknown;
};
export type SourceRequest =
  | {op:"globals"; start?:number; limit?:number; version?:string}
  | {
      op: "scan";
      version?: string;
      start?: number;
      search?: string;
      kind?: string;
      anchor?: string;
      icons?: boolean;
    }
  | { op: "plan"; version: string; edits: SourceEdit[]; globals?:boolean }
  | { op: "plan"; version: string; edit: SourceEdit }
  | {op:"plan";globals:true;version:string;extract:{name:string;ids:string[];destination?:string}}
  | { op: "commit" | "undo" | "redo"; token: string; confirm: true; globals?:boolean }
  | { op: "status" | "cancel"; token: string; globals?:boolean };
const hash = z.string().regex(/^[a-f0-9]{64}$/),
  row = z.looseObject({
    id: hash,
    kind: z.string(),
    file: z.string(),
    line: z.int().positive(),
    props: z.record(z.string(), z.unknown()).optional(),
  });
const sourceResult = z.discriminatedUnion("state", [
  z.object({
    state: z.literal("indexed"),
    version: hash,
    rows: z.array(row).max(100),
    issues: z.array(z.object({ file: z.string(), reason: z.string() })),
    total: z.int().nonnegative(),
    icons: z.array(z.string()).optional(),
    globalHistory:z.object({undo:z.uuid().optional(),redo:z.uuid().optional(),stale:z.boolean()}).optional(),
  }),
  z.object({
    state: z.literal("planned"),
    globalRevisions: z.array(z.object({file:z.string(),before:hash,after:hash})).max(32).optional(),
    extraction:z.array(z.object({name:z.string(),scope:z.string(),value:z.string(),next:z.string(),owner:z.string(),revision:hash,nextRevision:hash,extraction:z.literal(true),insert:z.boolean().optional()})).max(33).optional(),
    token: z.uuid(),
    expires: z.number(),
    file: z.string(),
    files: z
      .array(
        z.object({
          file: z.string(),
          scope: z.string(),
          spans: z.array(
            z.object({
              start: z.int(),
              end: z.int(),
              expected: z.string(),
              replacement: z.string(),
            }),
          ),
          impact: z.array(z.string()),
        }),
      )
      .min(1)
      .max(32),
    spans: z.array(
      z.object({
        start: z.int(),
        end: z.int(),
        expected: z.string(),
        replacement: z.string(),
      }),
    ),
    impact: z.array(z.string()),
    coverage: z.literal("static"),
    scope: z.string(),
    render: z.literal("unverified"),
  }),
  z.object({ state: z.literal("cancelled") }),
  z.object({ state: z.literal("uncertain"), transaction: z.uuid() }),
  z.object({ state: z.literal("unchanged"), transaction: z.uuid() }),
  z.object({
    state: z.literal("saved"),
    version: hash,
    transaction: z.uuid(),
    refreshRequired: z.boolean().optional(),
    render: z.literal("unverified"),
    undo: z.uuid().optional(),
    redo: z.uuid().optional(),
  }),
]);
export type TransportAction =
  | { op: "seek"; ms: number }
  | { op: "rate"; factor: 0.1 | 0.25 | 0.5 | 1 | 2 }
  | { op: "step"; frames: number; fps: number }
  | { op: "loop"; enabled: boolean; fromMs?: number; toMs?: number }
  | { op: "solo"; track: string | null }
  | {
      op:
        | "play"
        | "pause"
        | "resume"
        | "replay"
        | "reverse"
        | "reset"
        | "dispose"
        | "sample";
    };
type Bridge = {
  transport: (
    instance: string,
    input: Record<string, unknown>,
  ) => Task<Record<string, unknown>>;
};
const clock = z.looseObject({
  protocol: z.literal("transport-v1"),
  state: z.enum(["idle", "paused", "playing", "finished"]),
  epoch: z.int().nonnegative(),
  id: z.uuid().optional(),
  timeMs: z.number().optional(),
  durationMs: z.number().optional(),
  geometry: z
    .looseObject({ target: z.uuid(), visual: z.array(z.number()).length(4) })
    .optional(),
});
type Group = "track" | "component" | "element" | "artboard";
type Simulation = {
  frames: object[];
  durationMs: number;
  offsetMs?: number;
  easing?: string;
};
type Open =
  | { target: string; transition: true }
  | ({ target: string; scope?: Group } & (
      | { targetIds: string[]; windowMs?: number }
      | { simulation: Simulation | Simulation[] }
    ));
async function unwrap<T>(task: Task<T>) {
  const result = await task;
  if (!result.ok)
    throw Object.assign(new Error(result.error.message), {
      code: result.error.code,
    });
  return result.value;
}
export async function sourceRequest(host:StudioRuntime,session:SessionId,input:SourceRequest){
  if(!host.components)throw Error("UNSUPPORTED");
  const result=await unwrap(host.components(session,JSON.stringify(input)));
  if(input.op==="globals"){
    return z.object({state:z.literal("indexed"),version:hash,rows:z.array(row).max(1000),issues:z.array(z.object({file:z.string(),reason:z.string()})).max(32),total:z.int().min(0).max(25000),globalHistory:z.object({undo:z.uuid().optional(),redo:z.uuid().optional(),stale:z.boolean()}).optional()}).parse(result);
  }
  return sourceResult.parse(result);
}
// One client per selected mount. No source method runs as a side effect of transport.
export function componentTools(
  host: StudioRuntime,
  session: SessionId,
  bridge: Bridge,
  instance: string,
) {
  let sequence = 0;
  let active: { id: string; epoch: number } | undefined;
  let pending = false;
  async function request(input: Record<string, unknown>) {
    if (pending) throw Error("BUSY");
    pending = true;
    try {
      return clock.parse(await unwrap(bridge.transport(instance, input)));
    } finally {
      pending = false;
    }
  }
  return {
    async source(input: SourceRequest) {
      if (!host.components) throw Error("UNSUPPORTED");
      if (active && ["commit", "redo", "undo"].includes(input.op))
        throw Error("BUSY");
      return sourceRequest(host,session,input);
    },
    async trace(site: z.infer<typeof row>) {
      if (typeof site.probe !== "string") throw Error("UNSUPPORTED");
      const sample = await request({ op: "samples", probe: site.probe });
      return {
        traces: site.traces,
        observations: sample.samples,
        scope: "source-site" as const,
      };
    },
    describe: (scope: Group = "element") => request({ op: "describe", scope }),
    async open(input: Open) {
      if (active) throw Error("BUSY");
      const state = await request({ ...input, op: "open" });
      if (!state.id || state.state !== "paused")
        throw Error("INVALID_RESPONSE");
      active = { id: state.id, epoch: state.epoch };
      sequence = 0;
      return state;
    },
    async send(input: TransportAction) {
      if (!active) throw Error("STALE_TARGET");
      try {
        const state = await request({
          ...input,
          ...active,
          sequence: ++sequence,
        });
        if (state.state === "idle") active = undefined;
        else if (
          input.op === "replay" &&
          state.id === active.id &&
          state.epoch > active.epoch
        )
          active.epoch = state.epoch;
        else if (state.id !== active.id || state.epoch !== active.epoch)
          throw Error("STALE_TARGET");
        return state;
      } catch (e) {
        if ((e as { code?: string }).code === "STALE_TARGET")
          active = undefined;
        throw e;
      }
    },
  };
}

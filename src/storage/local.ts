import {codeResponse} from "./code";
import { z } from "zod";
const revision=z.string().regex(/^[a-f0-9]{64}$/);
const png=z.string().max(4000000).regex(/^iVBORw0KGgo[A-Za-z0-9+/]+=*$/);
const visualReview=z.union([
 z.strictObject({error:z.string().max(240)}),
 z.strictObject({revision,before:png,after:png}),
 z.strictObject({revision,label:z.string().max(100),choices:z.array(z.strictObject({id:z.string(),label:z.string(),route:z.string(),version:z.string()})).max(64)})
]);
const scalar = z.union([z.int().min(0).max(10000), z.string().max(64)]);
const hybridReview = z.union([
  z.strictObject({ phase: z.enum(["sampled", "discarded"]) }),
  z.strictObject({
    phase: z.enum([
      "native",
      "prepared",
      "queued",
      "delivered",
      "external-review",
      "review-only",
      "validated",
    ]),
    digest:z.string().regex(/^[a-f0-9]{64}$/).optional(),
    viewport:z.strictObject({width:z.int().positive(),height:z.int().positive()}).optional(),
    draft: z.uuid(),
    version: z.uuid(),
    expires: z.int(),
    paired: z.boolean(),
    file: z.string().max(4096),
    tag: z.string().max(64),
    scope: z.enum(["instance", "page", "global"]),
    coverage: z.literal("individual simulations only"),
    intents: z
      .array(
        z.strictObject({
          property: z.string().max(64),
          value: scalar,
          initial: scalar,
          route: z.enum(["native", "proposal", "external-review", "protected"]),
        }),
      )
      .min(1)
      .max(6),
    kind: z
      .enum([
        "loading",
        "empty",
        "error",
        "success",
        "interaction",
        "component",
        "style",
      ])
      .optional(),
    steps: z.array(z.string().min(1).max(240)).min(1).max(6).optional(),
    spans: z
      .array(
        z.strictObject({
          start: z.int().nonnegative(),
          end: z.int().nonnegative(),
          expected: z.string().max(80),
          replacement: z.string().max(80),
        }),
      )
      .max(6)
      .optional(),
  }),
]);
import { commandResultSchema } from "../engine/commands/protocol.mjs";
import type {
  Project,
  Catalog,
  StudioProjects,
  StudioRequest,
  StudioChange,
  Result,
} from "../../contracts/Quil-Engine-Contract";

const restart =
  "Local session unavailable. Restart Quil and open the new private link.";
const interrupted =
  "Local connection lost. Check the terminal and rescan when connected.";

// Validate the fields rendered by the picker before exposing a remote response.
function strings(value: unknown) {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
}
function candidate(value: Project) {
  return (
    typeof value?.id === "string" &&
    typeof value.label === "string" &&
    typeof value.framework === "string" &&
    strings(value.scripts) &&
    strings(value.warnings) &&
    Array.isArray(value.managers) &&
    value.managers.every((m) => ["npm", "pnpm", "yarn"].includes(m))
  );
}
function catalog(value: Catalog, id: string) {
  return (
    candidate(value) &&
    value.id === id &&
    Number.isSafeInteger(value.files) &&
    strings(value.missing) &&
    strings(value.unresolved) &&
    strings(value.technologies) &&
    Array.isArray(value.states) &&
    Array.isArray(value.animations) &&
    Array.isArray(value.pages) &&
    value.pages.every(
      (p) =>
        typeof p?.id === "string" &&
        (p.pattern === null || typeof p.pattern === "string"),
    ) &&
    Array.isArray(value.components) &&
    value.components.every(
      (c) =>
        typeof c?.id === "string" &&
        typeof c.name === "string" &&
        typeof c.coverage === "string",
    )
  );
}
export async function connectLocal(): Promise<StudioProjects | undefined> {
  if (!location.hash.startsWith("#quil=")) return;
  const link = /^#quil=(\d{1,5})\.([a-f0-9]{64})(&connect=1)?$/.exec(location.hash);
  history.replaceState(null, "", location.pathname + location.search);
  if (
    !link ||
    window.top !== window ||
    Number(link[1]) > 65535 ||
    !Number(link[1])
  )
    throw Error(restart);
  // Some embedded browsers expose a denied permission but still send the
  // request. Respect an explicit refusal before transmitting the pairing secret.
  if (location.protocol === "https:" && navigator.permissions) {
    for (const name of ["loopback-network", "local-network-access"]) {
      let permission: PermissionStatus;
      try {
        permission = await navigator.permissions.query({name: name as PermissionName});
      } catch {
        continue; // Unsupported permission name. The browser still enforces fetch.
      }
      if (permission.state === "denied") throw Error(restart);
      break;
    }
  }
  const url = "http://127.0.0.1:" + link[1] + "/rpc";
  let credential = link[2],
    expired = false;
  const polls = new Map<unknown,AbortController>();
  async function call(args: StudioRequest) {
    if (expired) throw Error(restart);
    const session=args[1];
    const polling=args[0]==="inspection" && (args[2]==="poll" || args[2]?.startsWith("poll:{"));
    if(args[0]==="stop")polls.get(session)?.abort();
    const control=polling?new AbortController():undefined;
    if(control)polls.set(session,control);
    try {
    const response = await fetch(url, {
      method: "POST",
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      signal: control ? AbortSignal.any([control.signal,AbortSignal.timeout(30000)]) : AbortSignal.timeout(args[0] === "visual_review" ? 180000 : args[0] === "launch" ? 40000 : args[0] === "install" ? 255000 : args[0] === "changes" ? 5000 : args[0] === "agent_workspace" ? 120000 : 30000),
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + credential,
        "X-Quil-Version": "0.12",
      },
      body: JSON.stringify(args),
    });
    if (response.status === 401) expired = true;
    if (!response.ok) throw Error(expired ? restart : interrupted);
    return await response.json();
    }finally{if(control && polls.get(session)===control)polls.delete(session);}
  }
  const paired = await call(link[3] ? ["pair", "connect-v1"] : ["pair"]);
  if (link[3] && (paired?.connector?.protocol !== "connect-v1" ||
      typeof paired.connector.version !== "string" ||
      !/^1\.\d+\.\d+$/.test(paired.connector.version)))
    throw Error("Incompatible Quil Connect. Restart with a supported version.");
  if (typeof paired?.token !== "string" || !/^[a-f0-9]{64}$/.test(paired.token))
    throw Error(restart);
  credential = paired.token;
  let cursor = 0,
    scanning = false,
    epoch = 0;
  async function request<T>(args: StudioRequest): Promise<Result<T>> {
    try {
      const refresh = args[0] === "rescan";
      if (refresh) {
        scanning = true;
        epoch++;
      }
      const result = await call(args).finally(() => {
        if (refresh) scanning = false;
      });
      if (
        result?.ok === false &&
        typeof result.error?.message === "string" &&
        typeof result.error.nextAction === "string" &&
        typeof result.error.code === "string"
      )
        return result;
      if (result?.ok === true) {
        const v = result.value;
        if(args[0]==="components" && ["indexed","planned","uncertain","saved","cancelled"].includes(v?.state))return result;
        if(args[0]==="install" && v===true) return result;
        if(args[0]==="agent_workspace" && typeof v==="string" && v.length<=4000000) return result;
        if(args[0]==="visual_review"){
          const parsed=visualReview.safeParse(v);
          if(parsed.success)return {ok:true,value:parsed.data as T};
          throw Error(interrupted);
        }
        if (args[0] === "code") {
          const parsed=codeResponse.safeParse(v);
          if(parsed.success)return {ok:true,value:parsed.data as T};
          throw Error(interrupted);
        }
        if (args[0] === "hybrid") {
          const parsed = hybridReview.safeParse(v);
          if (parsed.success) return { ok: true, value: parsed.data as T };
        }
        if (args[0] === "hybrid_apply") {
          const parsed = commandResultSchema.safeParse(v);
          if (parsed.success) {
            const r = parsed.data;
            if ((r.state==="verified" || r.state==="saved-unverified" || r.state==="uncertain") &&
              r.command===JSON.parse(args[2]).draft && (r.state==="uncertain" || ("receipt" in r && r.receipt.intent==="edit")))
              return {ok:true,value:r as T};
          }
          throw Error(interrupted);
        }
        if (args[0] === "command") {
          const parsed = commandResultSchema.safeParse(v);
          if (parsed.success) return {ok:true,value:parsed.data as T};
        }
        if (
          args[0] === "visual" &&
          (v?.status === "undone" ||
            (v?.status === "saved" && typeof v.undo === "string") ||
            (v?.status === "ready" &&
              typeof v.ticket === "string" &&
              v.layoutPreview?.sourceEditable===false &&
              v.layoutPreview?.coverage==="mounted-only" &&
              v.layoutPreview?.assessment?.measurement==="simulated" &&
              Array.isArray(v.scopes) &&
              v.scopes.every(
                (s: unknown) =>
                  s === "global" || s === "instance" || s === "page",
              )))
        )
          return result;
        if (
          args[0] === "mapping" &&
          /^[a-f0-9]{64}$/.test(v?.trace) &&
          v.editable === false &&
          v.coverage === "mounted-only" &&
          Number.isSafeInteger(v.affected) &&
          v.affected > 0 &&
          Array.isArray(v.conditions)
        )
          return result;
        if (
          (args[0] === "authorize_case" || args[0] === "authorize_artboard") &&
          typeof v === "string" &&
          /^[a-f0-9]{64}$/.test(v)
        )
          return result;
        if (
          args[0] === "inspection" &&
          (v === null ||
            (typeof v?.request === "string" &&
              v.request.length === 36 &&
              [
                "activate_scenario",
                "verify_scenario",
                "reset_scenario",
                "explain_property",
                "get_edit_scopes",
                "get_impact",
                "get_selection",
                "inspect_element",
                "get_view_context",
                "highlight_element",
                "get_layout_context",
                "get_layout_constraints",
                "get_editable_properties",
                "assess_layout_change",
                "get_layout_impact",
                "verify_layout",
                "get_layout_issues",
                "visual_preflight",
                "command_preview",
                "command_capture",
                "command_verify",
                "command_history_target",
              ].includes(v.tool) &&
              (v.instance === undefined || typeof v.instance === "string")))
        )
          return result;
        if (args[0] === "choose" && Array.isArray(v) && v.every(candidate))
          return result;
        if (
          (args[0] === "select" || args[0] === "rescan") &&
          catalog(v, args[1])
        )
          return result;
        if (
          args[0] === "review" &&
          typeof v?.grant === "string" &&
          (v.next===undefined || (["webpack","turbopack"].includes(v.next?.compiler) &&
            typeof v.next.home==="string" && ["disabled","isolated"].includes(v.next.comparison) &&
            Array.isArray(v.next.packages) && v.next.packages.every((name:unknown)=>typeof name==="string"))) &&
          typeof v.script === "string" &&
          typeof v.label === "string" &&
          typeof v.manifest === "string" &&
          ["npm", "pnpm", "yarn"].includes(v.manager)
        )
          return result;
        if (
          ["launch", "attach", "status", "recover"].includes(args[0]) &&
          (v?.cases == null ||
            (Array.isArray(v.cases) &&
              v.cases.length <= 64 &&
              v.cases.every(
                (c: Record<string, unknown>) =>
                  c &&
                  typeof c.id === "string" &&
                  typeof c.stale === "boolean" &&
                  typeof c.version === "string" &&
                  /^[a-f0-9]{64}$/.test(c.version) &&
                  (!c.scope || typeof c.label === "string"),
              ))) &&
          typeof v?.session === "string" &&
          typeof v.project === "string" &&
          (args[0] === "status"
            ? v.session === args[1]
            : v.project === args[1]) &&
          typeof v.owned === "boolean" &&
          (v.basePath===undefined || typeof v.basePath==="string" && /^(?:\/[A-Za-z0-9_-]+)*$/.test(v.basePath)) &&
          (v.trailingSlash===undefined || typeof v.trailingSlash==="boolean") &&
          typeof v.instrumented === "boolean" &&
          (!v.instrumented ||
            v.owned ||
            (typeof v.bridge === "string" &&
              /^[a-f0-9-]{36}$/.test(v.bridge))) &&
          (args[0] === "status" ||
            args[0] === "recover" ||
            v.owned === (args[0] === "launch")) &&
          ["running", "failed"].includes(v.phase) &&
          /^http:\/\/127\.0\.0\.1:[1-9]\d{3,4}$/.test(v.origin) &&
          v.origin !== location.origin &&
          new URL(v.origin).origin === v.origin
        )
          return result;
        if (
          (args[0] === "evidence" ||
            args[0] === "frame" ||
            args[0] === "close" ||
            args[0] === "stop") &&
          v === undefined
        )
          return result;
      }
    } catch {
      /* A failed response never implies a successful operation. */
    }
    return {
      ok: false,
      error: {
        module: "runtime",
        code: "BRIDGE_UNAVAILABLE",
        message: expired ? restart : interrupted,
        nextAction: "",
        retryable: !expired,
      },
    };
  }
  return {
    runtime: {
      ...(typeof paired.designBranch==="string" && /^quil\/[a-f0-9]{12}$/.test(paired.designBranch)?{designBranch:paired.designBranch}:{}),
      ...(paired.agentWorkspace===true?{agentWorkspace:(session,query)=>request(["agent_workspace",session,query])}:{}),
      ...(paired.review===true?{visualReview:(session,query)=>request(["visual_review",session,query])}:{}),
      ...(paired.code==="session-v1"?{code:(session,query)=>request(["code",session,query])}:{}),
      ...(paired.hybrid === "proposal-only-v1"
        ? {
            hybrid: (session, payload) => request(["hybrid", session, payload]),
          }
        : {}),
      ...(paired.hybrid==="proposal-only-v1" && paired.hybridApply==="reviewed-apply-v1" ? {
        hybridApply:(session,ref)=>request(["hybrid_apply",session,JSON.stringify({
          ...ref,protocol:"reviewed-apply-v1",confirm:true
        })]),
      }:{}),
      command: (session, payload) => request(["command", session, payload]),
      authorizeCase: (session, id, target) => target === "artboard"
        ? request(["authorize_artboard", session, id])
        : request(["authorize_case", session, id]),
      ...(paired.components==="components-v1" ? {components:(session,payload)=>request(["components",session,payload])} : {}),
      visual: (session, payload) => request(["visual", session, payload]),
      mapping: (session, payload) => request(["mapping", session, payload]),
      replyPoll: paired.replyPoll==="inspection-v1",
      inspection: (session, payload) =>
        request(["inspection", session, payload]),
      evidence: (session, value) => request(["evidence", session, value]),
      report: (session, state) => request(["frame", session, state]),
      review: (id, script) => request(["review", id, script]),
      launch: (id, grant) => request(["launch", id, grant]),
      attach: (id, origin) => request(["attach", id, origin]),
      recover: (id) => request(["recover", id]),
      status: (id) => request(["status", id]),
      stop: (id) => request(["stop", id]),
    },
    ...((paired.installMode==="ci" || paired.installMode==="install") ? {
      setup: {mode:paired.installMode,run:()=>request<boolean>(["install",paired.installMode])}
    } : {}),
    choose: () => request(["choose"]),
    select: (id, manager) => request(["select", id, manager ?? null]),
    rescan: (id) => request(["rescan", id]),
    close: () => request(["close"]),
    listen(changed, connection, preview) {
      let stopped = false,
        timer: number;
      async function poll() {
        try {
          const stamp = epoch;
          const next: StudioChange = await call(["changes"]);
          if (stopped) return;
          if (
            !Number.isSafeInteger(next.cursor) ||
            next.cursor < cursor ||
            (next.project !== null && typeof next.project !== "string")
          )
            throw Error();
          if (next.preview !== null && typeof next.preview !== "string")
            throw Error();
          if (!scanning && epoch === stamp) {
            preview?.(next.preview);
            if (next.cursor > cursor && next.project) changed(next.project);
            cursor = next.cursor;
          }
          connection("");
        } catch {
          if (!stopped) connection(expired ? restart : interrupted);
        }
        if (!stopped && !expired) timer = window.setTimeout(poll, 320);
      }
      void poll();
      return () => {
        stopped = true;
        clearTimeout(timer);
      };
    },
  };
}

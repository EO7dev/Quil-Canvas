import { z } from "zod";
import { appearance } from "./appearance.mjs";
import { SIZE_PROPERTIES,isGap } from "./spacing.mjs";

const id = z.uuid();
const integer = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const pixels = z.number().int().min(0).max(10000);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const scope = z.enum(["instance", "page", "global"]);
const context = z.strictObject({ kind: z.literal("base") });
// M07b live sizing properties. One authoritative property-intent model: a
// capability binds exactly one property and can never authorize another.
export const commandPropertySchema = z.enum([...SIZE_PROPERTIES,...appearance.commandProperties]);
export const commandValueSchema=z.union([pixels,z.string().max(appearance.TEXT_LIMIT).refine(appearance.anyTyped)]);
const valueBound=(v)=>appearance.validCommandValue(v.property??"padding",v.value);
const gapOwner=z.strictObject({kind:z.enum(["flex","grid"]),children:z.int().min(2).max(64)});
const history = z.strictObject({ undo: integer, redo: integer,
  undoProperty: commandPropertySchema.optional(), redoProperty: commandPropertySchema.optional(),
});
const fault = z.strictObject({
  module: z.string().min(1).max(40),
  code: z.string().min(1).max(64),
  message: z.string().min(1).max(2000),
  nextAction: z.string().min(1).max(2000),
  retryable: z.boolean(),
  command: id.optional(),
  file: id.optional(),
});
const version = z.strictObject({ file: id, revision: digest });
export const commandReceiptSchema = z
  .strictObject({
    project: id,
    command: id,
    transaction: id,
    intent: z.enum(["edit", "undo", "redo"]),
    before: version,
    after: version,
  })
  .refine(
    (r) =>
      r.before.file === r.after.file && r.before.revision !== r.after.revision,
  );
const pageValues = z.array(pixels).min(2).max(64);
const pageViewport = z.strictObject({width:integer.positive(),height:integer.positive()});
export const pageRenderCheck = z.strictObject({
  parentSite:id,values:pageValues,viewport:pageViewport,
});
export const pageProperty = (p) => ["width","height","padding","border-radius"].includes(p);
const check = z.strictObject({
  file: id,
  revision: digest,
  site: id,
  external: z.boolean(),
  tag: z.string().min(1).max(64),
  context,
  property: commandPropertySchema,
  value: commandValueSchema,
  gapOwner:gapOwner.optional(),
  page:pageRenderCheck.optional(),
}).refine(v=>isGap(v.property)===!!v.gapOwner&&valueBound(v)&&(!v.page||pageProperty(v.property)&&!v.external));

// Source, patches, paths, proofs and permits never arrive in a command request.
export const commandRequestSchema = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("capabilities"),
    instance: id,
    property: commandPropertySchema,
    context: context.default({ kind: "base" }),
  }),
  z.strictObject({
    action: z.literal("begin"),
    command: id,
    capability: id,
    scope,
    sharedState: z.string().min(1).max(64).optional(),
  }),
  z.strictObject({
    action: z.literal("update"),
    command: id,
    sequence: integer.min(1),
    value: commandValueSchema,
  }),
  z.strictObject({
    action: z.literal("commit"),
    command: id,
    sequence: integer,
  }),
  ...["cancel", "status", "verifyAgain", "undo", "redo"].map((action) =>
    z.strictObject({ action: z.literal(action), command: id }),
  ),
  z.strictObject({ action: z.literal("history") }),
]);

const editing = {
  property: commandPropertySchema.optional(),
  command: id,
  instance: id,
  sequence: integer,
  value: commandValueSchema,
  scope,
  sourcePreview: z.string().max(16384),
  history,
};
const saved = {
  coverage:z.strictObject({scope,viewport:pageViewport,peers:z.int().min(0).max(64)}).optional(),
  property: commandPropertySchema.optional(),
  command: id,
  receipt: commandReceiptSchema,
  check: check.optional(),
  verification: z.enum([
    "waiting",
    "matched",
    "different",
    "inactive",
    "unverified",
  ]),
  history,
};
export const commandResultSchema = z
  .discriminatedUnion("state", [
    z.strictObject({
      state: z.literal("preparing"),
      property: commandPropertySchema.optional(),
      command: id,
      intent: z.enum(["edit", "undo", "redo"]),
      history,
    }),
    z.strictObject({
      state: z.literal("available"),
      property: commandPropertySchema.optional(),
      capability: id,
      instance: id,
      value: commandValueSchema,
      scopes: z
        .array(scope)
        .min(1)
        .max(3)
        .refine((v) => new Set(v).size === v.length),
      expires: integer,
      history,
    }),
    ...["editing", "saving", "verifying"].map((state) =>
      z.strictObject({ state: z.literal(state), ...editing }),
    ),
    z.strictObject({
      state: z.literal("unchanged"),
      property: commandPropertySchema.optional(),
      command: id,
      reason: z.enum(["cancel", "no-op"]),
      history,
    }),
    ...["saved-unverified", "verified"].map((state) =>
      z.strictObject({
        state: z.literal(state),
        ...saved,
        ...(state === "saved-unverified" ? { error: fault.optional() } : {}),
      }),
    ),
    z.strictObject({
      state: z.literal("rejected"),
      property: commandPropertySchema.optional(),
      command: id,
      error: fault,
      value: commandValueSchema.optional(),
      history,
    }),
    z.strictObject({
      state: z.literal("uncertain"),
      property: commandPropertySchema.optional(),
      command: id,
      transaction: id,
      error: fault,
      history,
    }),
    z.strictObject({
      state: z.literal("history"),
      history,
      active: id.optional(),
      latest: id.optional(),
    }),
  ])
  .superRefine((value, context) => {
    if ("value" in value && value.value!==undefined && !valueBound(value)) context.addIssue({code:"custom",message:"Unbound command value."});
    if (value.state === "verified" || value.state === "saved-unverified") {
      if (
        value.receipt.command !== value.command ||
        (value.state === "verified" &&
          (value.verification !== "matched" || !value.check)) ||
        (value.state === "saved-unverified" &&
          value.verification === "matched") ||
        (value.check &&
          (value.check.file !== value.receipt.after.file ||
            value.check.revision !== value.receipt.after.revision ||
            value.check.property !== (value.property ?? "padding")))
      )
        context.addIssue({
          code: "custom",
          message: "Unbound source or render receipt.",
        });
    }
    if (
      (value.state === "rejected" ||
        value.state === "uncertain" ||
        value.state === "saved-unverified") &&
      value.error?.command &&
      value.error.command !== value.command
    )
      context.addIssue({ code: "custom", message: "Unbound command error." });
  });

// Private recovery data in the existing coordinator journal. Only the host
// constructs it; replay still validates source revisions and the same mapper.
export const commandJournalSchema = z.strictObject({
  version: z.literal(1),
  command: id,
  signature: digest,
  sequence: integer.min(1),
  intent: z.enum(["edit", "undo", "redo"]),
  entry: id,
  file: id,
  ordinal: integer.min(1),
  scope,
  // Version 1 journals predate M07b and are always padding records; the
  // default keeps them readable without reinterpreting them as another
  // property. New records carry the exact edited property.
  property: commandPropertySchema.default("padding"),
  valueBefore: commandValueSchema,
  valueAfter: commandValueSchema,
  patch: z
    .strictObject({
      start: integer,
      expected: z.string().max(65536),
      replacement: z.string().max(65536),
    })
    .refine((p) => p.expected !== p.replacement),
  binding: z.strictObject({
    owner: z.string().min(1).max(1024),
    siteBefore: id,
    siteAfter: id,
    tag: z.string().min(1).max(64),
    external: z.boolean(),
    verifiable: z.boolean(),
    scenario: z.strictObject({
      id: z.string().regex(/^[A-Za-z][A-Za-z0-9._-]{0,63}$/),
      version: digest,
    }).optional(),
    parent: z
      .strictObject({
        path: z.string().min(1).max(1024),
        siteBefore: id,
        siteAfter: id,
      })
      .nullable(),
    index: integer,
    siblings: integer.min(1),
    parentCount: integer,
    count: integer.min(1),
    gapOwner:gapOwner.optional(),
    page:z.strictObject({before:pageValues,after:pageValues,viewport:pageViewport}).optional(),
  }),
  dependencies: z
    .array(
      z.strictObject({
        path: z.string().min(1).max(1024),
        revision: digest,
      }),
    )
    .min(1)
    .max(512)
    .refine((items) => new Set(items.map((d) => d.path)).size === items.length),
}).refine(v=>isGap(v.property)===!!v.binding.gapOwner&&appearance.validCommandValue(v.property,v.valueBefore)&&appearance.validCommandValue(v.property,v.valueAfter) &&
  (!v.binding.scenario || (!v.binding.verifiable && !v.binding.page)) &&
  (!v.binding.page || (v.scope==="page" && pageProperty(v.property) && !v.binding.external &&
    v.binding.parent && v.binding.parentCount===1 && v.binding.verifiable &&
    v.binding.page.before.length===v.binding.siblings && v.binding.page.after.length===v.binding.siblings &&
    v.binding.count===v.binding.siblings && v.binding.page.before[v.binding.index]===v.valueBefore &&
    v.binding.page.after[v.binding.index]===v.valueAfter &&
    v.binding.page.before.every((n,i)=>n===v.binding.page.after[i] || n===v.valueBefore&&v.binding.page.after[i]===v.valueAfter))));

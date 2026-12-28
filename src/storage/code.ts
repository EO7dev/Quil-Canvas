import { z } from "zod";
const number = z.int().nonnegative(),
  revision = z.string().regex(/^[a-f0-9]{64}$/);
const field = z.string().max(4096).optional(),
  value = z.union([z.number(), z.string()]).optional();
const edit = z.strictObject({
  id: z.uuid(),
  at: number,
  before: revision,
  after: revision,
  intent: z.enum(["edit", "undo", "redo"]),
  origin: z.enum(["Hybrid", "Manual", "Agent"]),
  property: field,
  scope: field,
  tag: field,
  scenario: field,
  scenarioVersion: revision.optional(),
  route: field,
  initial: value,
  value,
  verified: z.boolean(),
});
const stats = {
  added: number.optional(),
  removed: number.optional(),
  limited: z.boolean(),
  disk: z.enum(["current", "external", "missing"]),
};
const file = z.strictObject({
  ...stats,
  id: z.uuid(),
  path: z.string(),
  history: z.array(edit).min(1).max(4096),
  mixed: z.boolean(),
  changed: z.boolean(),
});
const row = z.strictObject({
  a: number.optional(),
  b: number.optional(),
  old: z.string().optional(),
  next: z.string().optional(),
  skip: number.optional(),
  changed: z.boolean().optional(),
  words: z
    .array(z.tuple([z.number(), z.string()]))
    .max(80)
    .optional(),
});
const patch = z.strictObject({
  ...stats,
  revision,
  rows: z.array(row).max(3000),
});
export const codeResponse: z.ZodType<
  import("../../contracts/Quil-Engine-Contract").CodeResponse
> = z.union([
  z.strictObject({ count: number }),
  z.strictObject({ files: z.array(file).max(4096) }),
  patch,
]);

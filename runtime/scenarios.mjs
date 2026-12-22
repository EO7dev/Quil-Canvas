import { z } from "zod";
import { mkdirSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { hash } from "../src/engine/project/disk.ts";
import { reject } from "./coordination.mjs";

const id = z.string().regex(/^[A-Za-z][A-Za-z0-9._-]{0,63}$/);
const dependency = z.strictObject({
  path: z.string().min(1).max(256),
  revision: z.string().regex(/^[a-f0-9]{64}$/),
});
const base = { id, dependencies: z.array(dependency).min(1).max(24) };
const definition = z.strictObject({
  ...base,
  scope: z.enum(["page", "component"]),
  label: z.string().regex(/^[\p{L}\p{N} _.-]{1,64}$/u),
  route: z.string().regex(/^\/(?!\/)[A-Za-z0-9_/-]{0,160}$/),
  kind: z.enum(["route", "fixture", "network", "props", "story", "store"]),
  adapter: id,
  fixture: id,
  expected: id,
});
const identity = z.strictObject({
  ...base,
  attribute: z.string().regex(/^data-[a-z][a-z0-9-]{0,40}-id$/),
});
export const scenarioTools = {
  get_state_context: [
    "Read state hints. Inspect source, tests and development providers in the paired workspace. Register only reviewed reversible offline cases with file revisions from get_context.",
    {},
  ],
  register_scenarios: [
    "Register named cases atomically. Use current dependency revisions. Never supply live data, URLs, secrets or code.",
    { scenarios: z.array(definition).min(1).max(32) },
  ],
  register_identity: [
    "Declare an existing data-*-id attribute on siblings. Values remain in the preview.",
    identity.shape,
  ],
  list_scenarios: ["List registered cases and stale dependencies.", {}],
  activate_scenario: [
    "Activate a named offline development case on the current route and check its rendered evidence.",
    { id },
  ],
  verify_scenario: ["Recheck current rendered evidence.", { id }],
  reset_scenario: ["Restore the previous state of the active case.", { id }],
  remove_scenario: [
    "Remove a local registration. Reset any active preview first.",
    { id },
  ],
};
export function scenarioRegistry(
  lease,
  state = join(homedir(), ".quil", "scenarios"),
) {
  function access(l, operation, write = false) {
    if (!write && !existsSync(join(state, "states.sqlite")))
      return operation([]);
    mkdirSync(state, { recursive: true, mode: 0o700 });
    const db = new DatabaseSync(join(state, "states.sqlite"));
    try {
      db.exec(
        "CREATE TABLE IF NOT EXISTS cases(root TEXT PRIMARY KEY, definitions TEXT NOT NULL)",
      );
      if (write) db.exec("BEGIN IMMEDIATE");
      const root = hash(l.root);
      const record = db
        .prepare("SELECT definitions FROM cases WHERE root=?")
        .get(root);
      const rows = record
        ? z
            .array(z.union([definition, identity]))
            .max(64)
            .parse(JSON.parse(record.definitions))
        : [];
      const result = operation(rows);
      if (write) {
        if (rows.length > 64) reject("LIMIT_EXCEEDED");
        db.prepare("INSERT OR REPLACE INTO cases VALUES(?,?)").run(
          root,
          JSON.stringify(rows),
        );
        db.exec("COMMIT");
      }
      return result;
    } finally {
      db.close();
    }
  }
  function summary(l, r) {
    let stale = false;
    try {
      stale = r.dependencies.some(
        (d) => l.resolve(d.path).revision !== d.revision,
      );
    } catch {
      stale = true;
    }
    const { dependencies, ...item } = r;
    return { ...item, stale, version: hash(JSON.stringify(r)) };
  }
  function list() {
    const l = lease();
    return access(l, (rows) => rows.map((r) => summary(l, r)));
  }
  async function run(tool, args) {
    const parsed = z.strictObject(scenarioTools[tool][1]).safeParse(args);
    if (!parsed.success) reject("INVALID_INPUT");
    const a = parsed.data;
    if (tool === "reset_scenario") return { id: a.id };
    const l = lease();
    if (tool === "get_state_context")
      return {
        states: l.catalog.states.slice(0, 128),
        motion: l.catalog.animations.slice(0, 64),
        cases: list(),
      };
    if (tool === "list_scenarios") return list();
    if (tool === "remove_scenario")
      return access(
        l,
        (rows) => {
          const i = rows.findIndex((r) => r.id === a.id);
          if (i < 0) reject("UNKNOWN_SCENARIO");
          rows.splice(i, 1);
          return { removed: a.id };
        },
        true,
      );
    const adding =
      tool === "register_scenarios"
        ? a.scenarios
        : tool === "register_identity"
          ? [a]
          : null;
    if (adding) {
      for (const r of adding) {
        if (summary(l, r).stale) reject("STALE_REVISION");
        for (const d of r.dependencies) await l.verifyFile(d.path);
      }
      if (!l.valid() || lease().catalog.id !== l.catalog.id)
        reject("STALE_REVISION");
      return access(
        l,
        (rows) => {
          for (const r of adding) {
            if (
              rows.some(
                (old) =>
                  old.id === r.id ||
                  ("attribute" in r && old.attribute === r.attribute),
              )
            )
              reject("DUPLICATE_ID");
            rows.push(r);
          }
          return { registered: adding.map((r) => r.id) };
        },
        true,
      );
    }
    const original = access(l, (rows) =>
      rows.find((r) => r.id === a.id && "kind" in r),
    );
    const item = original && summary(l, original);
    if (!item) reject("UNKNOWN_SCENARIO");
    if (item.stale) reject("STALE_REVISION");
    for (const d of original.dependencies) await l.verifyFile(d.path);
    if (
      !l.valid() ||
      !list().some((r) => r.version === item.version && !r.stale)
    )
      reject("STALE_REVISION");
    return item;
  }
  return { run, list };
}

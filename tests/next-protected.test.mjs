import { test } from "node:test";
import assert from "node:assert/strict";
import { protectedReview, sameSubject } from "../scripts/protected-review.mjs";
const scope = {
  account: "a",
  role: "reader",
  record: "42",
  route: "/invoices/42",
  seed: "s",
  revision: "1",
};
test("both protected renders must refer to the same full subject", () => {
  assert.ok(sameSubject(scope, { ...scope }));
  for (const key of Object.keys(scope)) {
    assert.equal(sameSubject(scope, { ...scope, [key]: "changed" }), false);
    assert.equal(sameSubject(scope, { ...scope, [key]: undefined }), false);
  }
});
for (const mode of [
  "live",
  "shared",
  "writer",
  "subject drift",
  "route drift",
]) {
  test(
    "protected comparison retires fixtures before launching on " + mode,
    async () => {
      const live = { label: "local", database: true };
      const closed = [],
        created = [];
      await assert.rejects(
        protectedReview({
          route: scope.route,
          live,
          fixture: async (key) => {
            created.push(key);
            return {
              services: mode === "live" ? live : { label: key, database: true },
              readOnly: mode !== "writer",
              isolation: mode === "shared" ? "same" : key,
              subject: async () => ({
                ...scope,
                route: mode === "route drift" ? "/elsewhere" : scope.route,
                revision: mode === "subject drift" ? key : "1",
              }),
              close: async () => closed.push(key),
            };
          },
        }),
        /Expected isolated|Shared service|Fixture scope/,
      );
      assert.deepEqual(created, closed);
    },
  );
}

import { settleFonts } from "../scripts/font-readiness.mjs";
test("unavailable adjusted fallback requires a loaded primary and a matching stack", async (t) => {
  const primary = { family: "Inter", status: "loaded", style: "normal" };
  const fallback = {
    family: "Inter Fallback",
    status: "error",
    style: "normal",
  };
  const fonts = [primary, fallback];
  fonts.ready = Promise.resolve();
  const prevDoc = globalThis.document,
    prevCss = globalThis.getComputedStyle;
  t.after(() => {
    if (prevDoc) globalThis.document = prevDoc;
    else delete globalThis.document;
    if (prevCss) globalThis.getComputedStyle = prevCss;
    else delete globalThis.getComputedStyle;
  });
  globalThis.document = {
    fonts,
    querySelectorAll: () => [{ getClientRects: () => [{}] }],
  };
  globalThis.getComputedStyle = () => ({
    fontFamily: 'Inter, "Inter Fallback"',
  });
  await settleFonts();
  primary.status = "error";
  await assert.rejects(settleFonts(), /Missing font/);
  primary.status = "unloaded";
  await assert.rejects(settleFonts(), /Missing font/);
  primary.status = "loaded";
  globalThis.getComputedStyle = () => ({
    fontFamily: '"Inter Fallback", Inter',
  });
  await assert.rejects(settleFonts(), /Missing primary/);
});

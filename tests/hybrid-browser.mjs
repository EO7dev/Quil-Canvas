import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { fixture, studio } from "./live-support.mjs";

test(
  "real hybrid selection, conditional source review, preview restoration and no promotion",
  { timeout: 90000 },
  async (t) => {
    const f = await fixture(t);
    const code =
      'import React from "react";import {createRoot} from "react-dom/client";const small=location.pathname==="/compact";createRoot(document.getElementById("root")).render(<main><article style={{width:small?90:180,height:64,padding:8}}>Payments</article></main>)';
    await f.write("main.jsx", code);
    const app = await studio(t, f.root, { hybrid: true });
    const { page, live, runtime, frame } = app;
    await app.button("Review dev").waitFor();
    const capabilities = await runtime.agent("connect");
    assert.equal(capabilities.hybrid, "proposal-only-v1");
    await assert.rejects(runtime.agent("begin_change", {}), /READ_ONLY/);
    await app.launch();
    const button = (name) => live.getByRole("button", { name, exact: true });
    await button("Edit").click();
    const article = frame.locator("article");
    await article.click();
    await live.getByText("Hybrid draft", { exact: true }).click();
    const add = async (prop, value) => {
      await live.getByLabel("Draft property").selectOption(prop);
      await live.getByLabel("Draft value").fill(String(value));
      await button("Add to draft").click();
    };
    const run = async (name) => {
      const response = page.waitForResponse(
        (r) =>
          r.request().method() === "POST" &&
          r.request().postDataJSON()?.[0] === "hybrid",
      );
      await button(name).click();
      const result = await (await response).json();
      assert.ok(result.ok, JSON.stringify(result));
      return result.value;
    };
    await add("width", 205);
    await button("Keep suggestions in this tab").click();
    await add("width", 210);
    await button("Undo draft change").click();
    assert.equal((await runtime.agent("take_draft")).available, false);
    const first = await run("Check draft");
    assert.equal(first.intents[0].value, 205);
    assert.equal(first.phase, "prepared");
    const shown = article.evaluate(
      (el) =>
        new Promise((resolve) => {
          const timer = setInterval(() => {
            if (getComputedStyle(el).width === "205px") {
              clearInterval(timer);
              resolve(true);
            }
          }, 20);
          setTimeout(() => {
            clearInterval(timer);
            resolve(false);
          }, 6000);
        }),
    );
    assert.equal((await run("Sample width")).phase, "sampled");
    assert.ok(await shown);
    assert.equal(
      await article.evaluate((el) => getComputedStyle(el).width),
      "180px",
    );
    await button("Restore suggestions").click();
    await add("height", 72);
    const batch = await run("Check draft");
    assert.deepEqual(
      batch.intents.map((x) => x.route),
      ["proposal", "native"],
    );
    assert.equal((await run("Share draft with agent")).phase, "queued");
    const task = await runtime.agent("take_draft");
    assert.ok(task.available);
    assert.equal(task.file, "main.jsx");
    assert.equal(JSON.stringify(task).includes("Payments"), false);
    const reply = {
      request: task.request,
      version: task.version,
      edits: task.intents.map((i) => ({
        property: i.property,
        replacement: String(i.value),
        ...i.slots[0],
      })),
    };
    assert.equal(
      (await runtime.agent("propose_draft", reply)).status,
      "review-only",
    );
    await assert.rejects(runtime.agent("propose_draft", reply), /STALE_TARGET/);
    const review = await run("Refresh proposal");
    assert.equal(review.spans.length, 2);
    assert.equal(
      review.digest,
      undefined,
      "individual probes cannot certify combined layout",
    );
    assert.equal(await readFile(join(f.root, "main.jsx"), "utf8"), code);
    await run("Discard draft");
    assert.equal(await button("Restore suggestions").count(), 0);
    await live.getByLabel("Draft property").selectOption("height");
    await button("Protect current value").click();
    const protectedDraft = await run("Check draft");
    assert.equal(protectedDraft.intents[0].route, "protected");
    await live.getByText("Plan a separate change", { exact: true }).click();
    await run("Request plan");
    const plan = await runtime.agent("take_draft");
    assert.equal(plan.kind, "empty");
    assert.deepEqual(plan.protectedValues, [{ property: "height", value: 64 }]);
    await runtime.agent("suggest_plan", {
      request: plan.request,
      version: plan.version,
      kind: "empty",
      steps: ["Use a synthetic list."],
    });
    await run("Refresh proposal");
    await live.getByText("Use a synthetic list.", { exact: true }).waitFor();
    await run("Discard draft");
    assert.equal(await readFile(join(f.root, "main.jsx"), "utf8"), code);
    assert.deepEqual(app.errors, []);
  },
);

test(
  "M08 studio reviews a static active branch, validates it once and exposes no writer",
  { timeout: 90000 },
  async (t) => {
    const f = await fixture(t);
    const code =
      'import React from "react";import {createRoot} from "react-dom/client";const regular=true;createRoot(document.getElementById("root")).render(<main><article style={{width:regular?180:90,height:64}}>Order</article><aside>Control</aside></main>)';
    await f.write("main.jsx", code);
    const app = await studio(t, f.root, { hybrid: true });
    const { page, live, runtime, frame } = app;
    await app.button("Review dev").waitFor();
    await runtime.agent("connect");
    await app.launch();
    const click = (name) =>
      live.getByRole("button", { name, exact: true }).click();
    await click("Edit");
    await frame.locator("article").click();
    await live.getByText("Hybrid draft", { exact: true }).click();
    const run = async (name) => {
      const reply = page.waitForResponse(
        (r) =>
          r.request().method() === "POST" &&
          r.request().postDataJSON()?.[0] === "hybrid",
      );
      await click(name);
      const result = await (await reply).json();
      assert.ok(result.ok, JSON.stringify(result));
      return result.value;
    };
    await live.getByLabel("Draft property").selectOption("height");
    await click("Protect current value");
    await live.getByLabel("Draft property").selectOption("width");
    await live.getByLabel("Draft value").fill("204");
    await click("Add to draft");
    assert.equal((await run("Check draft")).phase, "prepared");
    await run("Share draft with agent");
    const task = await runtime.agent("take_draft");
    assert.deepEqual(task.protectedValues, [{ property: "height", value: 64 }]);
    const result = await runtime.agent("propose_draft", {
      request: task.request,
      version: task.version,
      edits: [
        { property: "width", ...task.intents[0].slots[0], replacement: "204" },
      ],
    });
    assert.deepEqual(result, { status: "review-only" });
    const proposal = await run("Refresh proposal");
    assert.equal(proposal.spans[0].expected, "180");
    assert.match(proposal.digest, /^[0-9a-f]{64}$/);
    const approved = await run("Validate reviewed diff");
    assert.equal(approved.phase, "validated");
    assert.ok(!("ticket" in approved));
    assert.equal(
      await frame
        .locator("article")
        .evaluate((el) => getComputedStyle(el).width),
      "180px",
    );
    assert.equal(await readFile(join(f.root, "main.jsx"), "utf8"), code);
    await run("Discard draft");
    assert.deepEqual(app.errors, []);
  },
);

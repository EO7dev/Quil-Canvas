import test from "node:test";
import assert from "node:assert/strict";
import { fixture, studio } from "./live-support.mjs";

test(
  "10,000 declarations · browser search to second animation frame",
  { timeout: 150000 },
  async (t) => {
    const f = await fixture(t);
    await f.write(
      "app.css",
      Array.from(
        { length: 10000 },
        (_, i) => ".cell" + i + "{color:#" + (0x100000 + i).toString(16) + "}",
      ).join("\n"),
    );
    const { page, launch, click } = await studio(t, f.root);
    page.setDefaultTimeout(75000);
    await launch();
    const start = Date.now();
    await click("Globals");
    const panel = page.getByRole("dialog", { name: "Globals" });
    await panel.locator(".qlist button").first().waitFor();
    const firstPage = Date.now() - start;
    await panel.getByText("10000 results").waitFor();
    const loaded = Date.now() - start;
    const times = await panel.getByRole("searchbox").evaluate(async (input) => {
      const next = () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        );
      const samples = [];
      for (let i = 0; i < 100; i++) {
        const query = ".cell" + (9900 + i);
        const begin = performance.now();
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        ).set.call(input, query);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await next();
        if (
          !document.querySelector(".qglobals .qlist").innerText.includes(query)
        )
          throw Error("Stale results");
        samples.push(performance.now() - begin);
      }
      return samples;
    });
    times.sort((a, b) => a - b);
    console.log({ firstPage, loaded, p50: times[49], p95: times[94], max: times.at(-1) });
    assert.equal(times.length, 100);
    if (process.env.QUIL_STRICT_LAYOUT_PERF === "1")
      assert.ok(times[94] <= 50, "Globals search p95 exceeded 50 ms");
  },
);

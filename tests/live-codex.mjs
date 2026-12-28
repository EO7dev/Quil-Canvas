import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fixture, studio, jsx } from "./live-support.mjs";
import { withAgents } from "../scripts/agents.mjs";

// Opt in only with a trusted signed-in CLI and an account allowed to use credits.
// No provider stubs, external handoff or pre-written proposal in this test.
test(
  "live Codex generates a working interaction through the studio, verifies, merges and undoes",
  {
    skip: process.env.QUIL_LIVE_CODEX !== "1",
    timeout: 300000,
  },
  async (t) => {
    const { root } = await fixture(t);
    const source = () => readFileSync(join(root, "main.jsx"), "utf8");
    const { launch, page, click, errors } = await studio(t, root, {
      review: withAgents(root, undefined, "codex"),
      hybrid: true,
    });
    await launch();
    await click("Agent");
    page.setDefaultTimeout(30000);
    const provider = page.getByLabel("Coding agent");
    await provider.selectOption("codex");
    assert.match(
      await provider.locator("option:checked").innerText(),
      /CLI detected/,
    );
    await page.getByLabel("Agent task").selectOption({ label: "Edit state" });
    await page
      .getByLabel("Agent request")
      .fill(
        'Only change main.jsx. Replace the article with a React button id="pay" that uses useState to reveal a visible paragraph id="paid" with text Paid on click. Return exactly one state recipe for / with label Paid, click #pay and expect #paid. No tools needed.',
      );
    await click("Generate");
    await page.waitForFunction(
      () =>
        document.querySelector(".qaBoards strong") ||
        /failed|cancelled|unavailable|invalid|timed out|limit/i.test(
          document.querySelector(".qa output")?.textContent ?? "",
        ),
      undefined,
      { timeout: 195000 },
    );
    const board = page.locator(".qaBoards");
    assert.equal(
      await board.locator("section").count(),
      1,
      await page.locator(".qa output").innerText(),
    );
    assert.deepEqual(await board.locator("code").allTextContents(), [
      "main.jsx",
    ]);
    page.on("dialog", (d) => d.accept());
    await click("Review changes");
    assert.match(
      await page.locator(".qa section pre").last().textContent(),
      /useState/,
    );
    await click("Check states");
    await board.getByText(/Paid ✓/).waitFor();
    const preview = page.frameLocator(".qaBoards iframe");
    await preview.locator("#pay").click();
    await preview.locator("#paid").waitFor();
    assert.equal(await preview.locator("#paid").textContent(), "Paid");
    assert.equal(source(), jsx);
    await click("Review changes");
    await click("Merge selection");
    await page.getByText("Undo last merge").waitFor();
    assert.match(source(), /useState/);
    await click("Undo last merge");
    await page.getByText("Undo last merge").waitFor({ state: "hidden" });
    assert.equal(source(), jsx);
    assert.deepEqual(errors, []);
  },
);

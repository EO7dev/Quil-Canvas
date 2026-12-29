import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fixture, studio, jsx } from "./live-support.mjs";
import { withAgents } from "../scripts/agents.mjs";
const content = jsx.replace(
  "<article>Hello Quil</article>",
  '<button onClick={e=>e.currentTarget.textContent="Paid"}>Pay</button>',
);
test("agent proposal to interactive artboard, browser check, merge and undo", async (t) => {
  const { root } = await fixture(t);
  const { page, launch, click, errors } = await studio(t, root, {
    review: withAgents(root),
    hybrid: true,
  });
  const conflicts = [];
  page.on("response", (r) => {
    if (r.status() === 409) conflicts.push(r.request().postDataJSON()[0]);
  });
  await launch();
  await click("Agent");
  page.on("dialog", (d) => d.accept());
  page.setDefaultTimeout(22000);
  const get = () => readFile(join(root, "main.jsx"), "utf8");
  const upload = async (name, expect) => {
    await page.getByLabel("Agent request").fill("Add payment confirmation");
    await click("Prepare external handoff");
    await page.getByLabel("Agent response").fill(
      JSON.stringify({
        name,
        route: "/",
        files: [{ path: "main.jsx", content }],
        states: [
          { label: "Paid", route: "/", steps: [{ click: "button" }], expect },
        ],
      }),
    );
    await click("Import proposal");
    await page.locator(".qaBoards strong").filter({ hasText: name }).waitFor();
  };
  const action = async (name) => {
    await click("Review changes");
    await click(name);
  };
  try {
    await upload("Checkout", 'button:has-text("Paid")');
    await action("Preview artboard");
    const frame = page.frameLocator('iframe[title="Checkout"]');
    await frame.getByText("Pay", { exact: true }).click();
    await frame.getByText("Paid", { exact: true }).waitFor();
    assert.equal(await get(), jsx);
    await action("Check states");
    await page.getByText(/Paid ✓/).waitFor();
    await action("Merge selection");
    await page.getByText("Undo last merge").waitFor();
    assert.equal(await get(), content);
    await click("Undo last merge");
    await page.getByText("Undo last merge").waitFor({ state: "hidden" });
    assert.equal(await get(), jsx);
    assert.deepEqual(errors, []);
    assert.deepEqual(conflicts, []);
  } catch (e) {
    console.log(
      (
        await page
          .locator(".qa")
          .innerText({ timeout: 1000 })
          .catch(() => "no workspace")
      ).slice(0, 1200),
      errors,
    );
    throw e;
  }
});
test("two drafts remain independent and a failed behavior assertion blocks merge", async (t) => {
  const { root } = await fixture(t);
  const review = withAgents(root);
  t.after(() => review.agents.close());
  const ask = (action, data = {}) =>
    review.agents.request(
      { action, ...data },
      { active: () => true, origin: "http://127.0.0.1:4200", session: "one" },
    );
  const add = async (name) => {
    const q = {
      name,
      kind: "Edit state",
      provider: "claude",
      route: "/",
      parent: "",
      count: 1,
      context: "",
      prompt: "Pay",
    };
    await ask("brief", q);
    const r = await ask("import", {
      ...q,
      json: JSON.stringify({
        name,
        route: "/",
        states: [{ label: "missing", route: "/", expect: "#absent" }],
        files: [{ path: "main.jsx", content: content.replace("Pay", name) }],
      }),
    });
    return r.status.drafts.at(-1).id;
  };
  const action = async (id, a) => ask(a, (await ask("review", { id })).plan);
  const a = await add("First"),
    b = await add("Second"),
    c = await add("Third");
  assert.ok((await action(a, "preview")).status.drafts[0].url);
  const pair = (await action(b, "preview")).status.drafts;
  assert.notEqual(pair[0].url, pair[1].url);
  assert.match((await action(c, "preview")).error, /two maximum/);
  assert.match((await action(a, "verify")).error, /Check failed/);
  assert.match((await action(a, "apply")).error, /Resolve failed checks/);
  await ask("discard", { id: a });
  const editor = await action(c, "edit");
  assert.match(editor.status.drafts[1].link, /^http:\/\/127\.0\.0\.1:/);
  assert.match((await ask("review", { id: c })).error, /Stop editor/);
  assert.ok((await ask("stop", { id: c })).status);
  assert.equal(await readFile(join(root, "main.jsx"), "utf8"), jsx);
});

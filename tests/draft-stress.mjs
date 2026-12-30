import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fixture, jsx } from "./live-support.mjs";
import { withAgents } from "../scripts/agents.mjs";
const content = jsx.replace(
  "<article>Hello Quil</article>",
  '<button onClick={e=>e.currentTarget.textContent="Paid"}>Pay</button>',
);
import { chromium } from "playwright-core";

for (const simultaneous of [false, true]) {
  test(
    simultaneous
      ? "Load both drafts together"
      : "Load the first before launching the second",
    async (t) => {
      const browser = await chromium.launch({
        executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
      });
      t.after(() => browser.close());
      for (let i = 1; i <= 30; i++)
        await t.test("trial " + i, async (t) => {
          const { root } = await fixture(t);
          const review = withAgents(root);
          t.after(() => review.agents.close());
          const ask = (action, data = {}) =>
            review.agents.request(
              { action, ...data },
              {
                active: () => true,
                origin: "http://127.0.0.1:4200",
                session: "one",
              },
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
                files: [
                  { path: "main.jsx", content: content.replace("Pay", name) },
                ],
              }),
            });
            return r.status.drafts.at(-1).id;
          };
          const action = async (id, a) =>
            ask(a, (await ask("review", { id })).plan);
          const a = await add("First"),
            b = await add("Second"),
            c = await add("Third");

          const failures = [];
          async function open(url, name) {
            const page = await browser.newPage();
            t.after(() => page.close());
            page.on("pageerror", (e) => failures.push(e.message));
            page.on("response", (r) => {
              if (r.status() >= 400) failures.push(r.status() + " " + r.url());
            });
            await page.goto(url);
            await page
              .getByRole("button", { name, exact: true })
              .click({ timeout: 8000 });
            await page
              .getByText("Paid", { exact: true })
              .waitFor({ timeout: 3000 });
          }
          const first = (await action(a, "preview")).status.drafts[0].url;
          if (!simultaneous) await open(first, "First");
          const pair = (await action(b, "preview")).status.drafts;
          assert.notEqual(pair[0].url, pair[1].url);
          await Promise.all([
            simultaneous && open(first, "First"),
            open(pair[1].url, "Second"),
          ]);
          assert.deepEqual(failures, []);
          assert.match((await action(c, "preview")).error, /two maximum/);
          assert.equal(await readFile(join(root, "main.jsx"), "utf8"), jsx);
        });
    },
  );
}

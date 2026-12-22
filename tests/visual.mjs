import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fixture, studio } from "./live-support.mjs";
const component =
  'import React from "react";export function Pay({width=100}){return <button style={{width}}>Pay</button>}';
const main =
  'import React from "react";import {createRoot} from "react-dom/client";import {Pay} from "./Pay";createRoot(document.getElementById("root")).render(location.pathname==="/other"?<main><Pay/></main>:<main><Pay/><Pay/><Pay width={70}/></main>)';
for (const scope of ["This instance", "This page", "Across the product"]) {
  test(
    scope + " writes exactly one file and undo restores original bytes",
    async (t) => {
      const { root, write } = await fixture(t);
      await write("Pay.jsx", component);
      await write("main.jsx", main);
      const { button, live, frame, launch, page, errors } = await studio(
        t,
        root,
      );
      await launch();
      await live.getByRole("button", { name: "Edit", exact: true }).click();
      await frame.locator("button").nth(1).click();
      await live.getByLabel("New size in pixels").fill("130");
      await button("Choose where to apply").click();
      await live
        .getByText(/Apply 130px|needs a separate|Could not|again/)
        .first()
        .waitFor();
      assert.equal(
        await button(scope).count(),
        1,
        await live.locator(".visual-size").innerText(),
      );
      await button(scope).click();
      await live
        .getByRole("button", { name: "Undo size change", exact: true })
        .waitFor();
      const bytes = async (name) => readFile(join(root, name), "utf8");
      assert.equal(
        await bytes("Pay.jsx"),
        scope === "Across the product"
          ? component.replace("100", "130")
          : component,
      );
      assert.equal(
        await bytes("main.jsx"),
        scope === "This page"
          ? main.replace("<Pay/><Pay/>", "<Pay width={130}/><Pay width={130}/>")
          : scope === "This instance"
            ? main.replace("<Pay/><Pay/>", "<Pay/><Pay width={130}/>")
            : main,
      );
      const preview = await page.context().browser().newPage();
      const origin = new URL(await live.locator("iframe").getAttribute("src"))
        .origin;
      await preview.goto(origin);
      await preview.locator("button").first().waitFor();
      assert.deepEqual(
        await preview
          .locator("button")
          .evaluateAll((nodes) => nodes.map((n) => n.offsetWidth)),
        [scope === "This instance" ? 100 : 130, 130, 70],
      );
      await preview.goto(origin + "/other");
      assert.equal(
        await preview.locator("button").evaluate((n) => n.offsetWidth),
        scope === "Across the product" ? 130 : 100,
      );
      await preview.close();
      await live
        .getByRole("button", { name: "Undo size change", exact: true })
        .click();
      await live.getByText("Change undone").waitFor();
      assert.equal(await bytes("Pay.jsx"), component);
      assert.equal(await bytes("main.jsx"), main);
      assert.deepEqual(errors, []);
    },
  );
}
test("cancel, competing agent and invalidated plan preserve external work", async (t) => {
  const { root, write } = await fixture(t);
  await write("Pay.jsx", component);
  await write("main.jsx", main);
  const { button, live, frame, launch, runtime } = await studio(t, root, {
    writes: true,
  });
  await button("Review dev").waitFor();
  const ask = runtime.agent;
  await ask("connect");
  await launch();
  await live.getByRole("button", { name: "Edit", exact: true }).click();
  await frame.locator("button").nth(1).click();
  await live.getByLabel("New size in pixels").fill("130");
  await button("Choose where to apply").click();
  await live.locator(".visual-size").getByText("Cancel").click();
  assert.equal(await readFile(join(root, "main.jsx"), "utf8"), main);
  await button("Choose where to apply").click();
  await button("This instance").waitFor();
  const entry = (await ask("get_context")).files.find(
    (f) => f.path === "main.jsx",
  );
  const reservation = await ask("begin_change", entry);
  await button("This instance").click();
  await live
    .getByText(/Another edit is using/)
    .first()
    .waitFor();
  assert.equal(await readFile(join(root, "main.jsx"), "utf8"), main);
  await button("Choose where to apply").click();
  await button("This instance").waitFor();
  const after = main + "\n// external change";
  await ask("submit_patch", { change: reservation.change, content: after });
  await button("This instance").waitFor({ state: "detached" });
  assert.equal(await readFile(join(root, "main.jsx"), "utf8"), after);
});
test("a local static React component can be isolated without an existing size prop", async (t) => {
  const { root, write } = await fixture(t);
  const source =
    'import React from "react";import {createRoot} from "react-dom/client";function Pay(){return <button>Pay</button>} function App(){return <main><Pay/><Pay/></main>}createRoot(document.getElementById("root")).render(<App/>)';
  await write("main.jsx", source);
  const { page, button, live, frame, launch } = await studio(t, root);
  await launch();
  await live.getByRole("button", { name: "Edit", exact: true }).click();
  await frame.locator("button").nth(1).click();
  await live.getByLabel("New size in pixels").fill("130");
  await button("Choose where to apply").click();
  await button("Across the product").waitFor();
  assert.equal(await button("This instance").count(), 1);
  await button("This instance").click();
  await button("Undo size change").waitFor();
  const preview = await page.context().browser().newPage();
  await preview.goto(
    new URL(await live.locator("iframe").getAttribute("src")).origin,
  );
  await preview.locator("button").nth(1).waitFor();
  const widths = await preview
    .locator("button")
    .evaluateAll((nodes) => nodes.map((n) => n.offsetWidth));
  assert.equal(widths[1], 130);
  assert.notEqual(widths[0], 130);
  await preview.close();
  await button("Undo size change").click();
  await live.getByText("Change undone").waitFor();
  assert.equal(await readFile(join(root, "main.jsx"), "utf8"), source);
});

test("a scope ticket cannot be widened, replayed or used after expiry and undo rejects drift", async (t) => {
  const { root, write } = await fixture(t);
  const code =
    'import React from "react";import {createRoot} from "react-dom/client";createRoot(document.getElementById("root")).render(<main><div>Title</div></main>)';
  await write("main.jsx", code);
  let elapsed = 0;
  const { page, button, live, frame, launch } = await studio(t, root, {
    now: () => Date.now() + elapsed,
  });
  await launch();
  const queries = [];
  page.on("request", (r) => {
    if (
      r.url().endsWith("/rpc") &&
      r.method() === "POST" &&
      r.postDataJSON()[0] === "visual"
    )
      queries.push(r);
  });
  await live.getByRole("button", { name: "Edit", exact: true }).click();
  await frame.getByText("Title").click();
  await live.getByLabel("New size in pixels").fill("220");
  await button("Choose where to apply").click();
  await button("This instance").waitFor();
  assert.equal(await button("Across the product").count(), 0);
  const original = queries[0];
  const [tool, session, raw] = original.postDataJSON();
  const send = async (data) =>
    page.evaluate(
      async ([tuple, token]) => {
        const res = await fetch("/rpc", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Quil-Version": "0.11",
            Authorization: token,
          },
          body: JSON.stringify(tuple),
        });
        return res.json();
      },
      [[tool, session, JSON.stringify(data)], original.headers().authorization],
    );
  const plan = JSON.parse(raw);
  const use = async (ticket, scope) =>
    send({ ...plan, commit: { ticket, scope } });
  const first = (await send(plan)).value;
  assert.equal((await use(first.ticket, "global")).error.code, "UNSUPPORTED");
  assert.equal(
    (await use(first.ticket, "instance")).error.code,
    "STALE_TARGET",
  );
  const swapped = (await send(plan)).value;
  assert.equal(
    (
      await send({
        ...plan,
        context: { kind: "hover" },
        commit: { ticket: swapped.ticket, scope: "instance" },
      })
    ).error.code,
    "STALE_TARGET",
  );
  for (const context of [
    { kind: "media", edge: "max", px: 0 },
    { kind: "media", edge: "min", px: 10000 },
    { kind: "hover", selector: "*" },
  ]) {
    assert.equal(
      (await send({ ...plan, context })).error.code,
      "INVALID_INPUT",
    );
  }
  const second = (await send(plan)).value;
  elapsed += 31000;
  assert.equal(
    (await use(second.ticket, "instance")).error.code,
    "STALE_TARGET",
  );
  assert.equal(
    (await send({ ...plan, path: "../anything" })).error.code,
    "INVALID_INPUT",
  );
  assert.equal(await readFile(join(root, "main.jsx"), "utf8"), code);
  const third = (await send(plan)).value;
  const saved = await use(third.ticket, "instance");
  assert.equal(saved.value.status, "saved");
  assert.equal(
    (await use(third.ticket, "instance")).error.code,
    "STALE_TARGET",
  );
  const newer = code + "\n// new user work";
  await write("main.jsx", newer);
  const undo = await send({ undo: saved.value.undo });
  assert.equal(undo.ok, false);
  assert.equal(await readFile(join(root, "main.jsx"), "utf8"), newer);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, build } from "vite";
import { quilVite } from "../runtime/vite-bridge.mjs";

import { fixture, studio } from "./live-support.mjs";
for (const external of [true, false])
  test(
    "live React source, shared review and MCP invalidation, external=" +
      external,
    async (t) => {
      const { write, root } = await fixture(t);
      await write(
        "main.jsx",
        'import React from "react";import {createRoot} from "react-dom/client";import "./app.css";function Pay({n}){return <button className="pay">{n}</button>}createRoot(document.getElementById("root")).render(<main><article>Hello Quil</article><Pay n={1}/><Pay n={2}/></main>)',
      );
      await write(
        "app.css",
        ".pay { width: 120px } @media (min-width: 100px) { .pay { width: 120px } }",
      );
      let elapsed = 0;
      const { page, runtime, launch, live, frame, button, errors, click } =
        await studio(t, root, { now: () => Date.now() + elapsed });
      await button("Review dev").waitFor();
      const ask = runtime.agent;
      await ask("connect");
      if (external) {
        const { options } = await ask("get_context");
        const server = await createServer({
          root,
          plugins: [quilVite(options)],
          server: { host: "127.0.0.1", port: 0 },
          logLevel: "silent",
        });
        t.after(() => server.close());
        await server.listen();
        await ask("register_runtime", {
          origin: "http://127.0.0.1:" + server.httpServer.address().port,
        });
        await click("Open connected preview");
        await live.getByText("Live", { exact: true }).waitFor();
      } else await launch();
      const calls = [];
      let auth;
      page.on("request", (req) => {
        if (req.url().endsWith("/rpc") && req.method() === "POST") {
          const tuple = req.postDataJSON();
          if (tuple[0] === "mapping") {
            calls.push(tuple);
            auth = req.headers().authorization;
          }
        }
      });
      await live.getByRole("button", { name: "Edit", exact: true }).click();
      await frame.locator(".pay").first().click();
      await button("Explain source").click();
      const source = live.getByRole("region", { name: "Source" });
      await source
        .getByText(/mounted|[A-Z_]{3,}/)
        .first()
        .waitFor();
      assert.match(await source.innerText(), /2 mounted/);
      await button("Review shared source").click();
      await source.getByText(/app.css/).waitFor();
      assert.match(await source.innerText(), /min-width/);
      assert.match(await source.innerText(), /app.css · line 1 \[64, 69\)/);
      assert.match(await source.innerText(), /2 possible calls/);
      const replay = async (tuple) =>
        page.evaluate(
          async ([tuple, authorization]) => {
            const response = await fetch("/rpc", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "X-Quil-Version": "0.11",
                Authorization: authorization,
              },
              body: JSON.stringify(tuple),
            });
            return response.json();
          },
          [tuple, auth],
        );
      assert.equal((await replay(calls[1])).error.code, "STALE_TARGET");
      const proof = JSON.parse(calls[0][2]);
      const submit = (payload) =>
        replay(["mapping", calls[0][1], JSON.stringify(payload)]);
      const fresh = await submit(proof);
      assert.equal(fresh.value.owner, undefined);
      const invalid = structuredClone(proof);
      invalid.proof.ordinal++;
      assert.equal((await submit(invalid)).error.code, "UNMAPPED");
      invalid.proof.loaded[0].file = "../other.jsx";
      assert.equal((await submit(invalid)).error.code, "INVALID_INPUT");
      const changed = structuredClone(proof);
      changed.proof.context.state++;
      assert.equal(
        (await submit({ ...changed, review: fresh.value.review })).error.code,
        "STALE_TARGET",
      );

      const expire = (await submit(proof)).value;
      elapsed += 15001;
      for (const token of [
        { review: expire.review },
        { previous: expire.trace },
      ])
        assert.equal(
          (await submit({ ...proof, ...token })).error.code,
          "STALE_TARGET",
        );
      const { instance } = await ask("get_selection");
      const args = { instance, property: "width" };
      const result = await ask("explain_property", args);
      assert.deepEqual(result, {
        ownerId: result.ownerId,
        conditional: true,
        property: "width",
        trace: result.trace,
        scope: "shared",
        affected: 2,
        coverage: "mounted-only",
        editable: false,
      });
      for (const tool of ["get_edit_scopes", "get_impact"])
        assert.deepEqual(
          await ask(tool, { ...args, trace: result.trace }),
          result,
        );
      await assert.rejects(
        ask("explain_property", { instance, property: "text" }),
        (e) => e.reason === "DYNAMIC_SOURCE",
      );
      await frame
        .locator(".pay")
        .first()
        .evaluate((el) => (el.style.width = "55px"));
      await assert.rejects(ask("explain_property", args), (e) =>
        ["AMBIGUOUS_SOURCE", "UNSUPPORTED"].includes(e.reason),
      );
      await frame.locator("article").click();
      await assert.rejects(
        ask("get_impact", { ...args, trace: result.trace }),
        (e) => e.reason === "STALE_TARGET",
      );
      await live.getByLabel("Inspect property").selectOption("text");
      await button("Explain source").click();
      await source.getByText("Hello Quil").waitFor();
      await write("app.css", ".pay {width: 99px}");
      const stale = await submit(proof);
      assert.ok(!stale.ok);
      assert.deepEqual(errors, []);
    },
  );
test("20 occurrences, local override, stale width after CSS hot update", async (t) => {
  const { root, write } = await fixture(t);
  await write(
    "main.jsx",
    'import React from "react";import {createRoot} from "react-dom/client";import "./app.css";createRoot(document.querySelector("#root")).render(<main>{Array.from({length:20},(_,i)=><button className={i===19?"override":"normal"} key={i}>Pay</button>)}</main>)',
  );
  await write("app.css", "button{width:80px}.override{width:110px}");
  const { runtime, launch, live, frame, button } = await studio(t, root);
  await button("Review dev").waitFor();
  const ask = runtime.agent;
  await ask("connect");
  await launch();
  await live.getByRole("button", { name: "Edit", exact: true }).click();
  await frame.locator("button").first().click();
  const { instance } = await ask("get_selection");
  const args = { instance, property: "width" };
  const before = await ask("explain_property", args);
  assert.equal(before.affected, 19);
  assert.equal(before.editable, false);
  assert.equal(
    (await ask("explain_property", { instance, property: "text" })).affected,
    20,
  );
  await write("app.css", "button{width:81px}.override{width:110px}");
  await frame
    .locator("button")
    .first()
    .evaluate(
      (el) =>
        new Promise((resolve, reject) => {
          const started = performance.now();
          function next() {
            if (getComputedStyle(el).width === "81px") resolve();
            else if (performance.now() - started > 3000)
              reject(Error("hot update failed"));
            else requestAnimationFrame(next);
          }
          next();
        }),
    );
  await assert.rejects(
    ask("get_impact", { ...args, trace: before.trace }),
    (e) => ["STALE_TARGET", "STALE_REVISION"].includes(e.reason),
  );
});
test("production Vite output has no Quil instrumentation", async (t) => {
  const { root, id, registry } = await fixture(t);
  const lease = registry.lease(id);
  const result = await build({
    root,
    plugins: [
      quilVite({
        root,
        studio: "http://127.0.0.1:4200",
        project: id,
        files: lease.authored.map((n) => [n, lease.resolve(n).file]),
      }),
    ],
    logLevel: "silent",
    build: { write: false },
  });
  const output = [result]
    .flat()
    .flatMap((r) => r.output.map((o) => o.code ?? o.source))
    .join("");
  assert.match(output, /Hello Quil/);
  assert.doesNotMatch(
    output,
    /__quil|data-quil-site|quilEvidence|mappingEvidence/,
  );
});

test("TSX source respects UTF-16 offsets, geometry properties, ambiguous identity and expressions", async (t) => {
  const { root, write } = await fixture(t);
  await write(
    "index.html",
    '<div id="root"></div><script type="module" src="/main.tsx"></script>',
  );
  await write(
    "main.tsx",
    'import React from "react";import {createRoot} from "react-dom/client";import "./app.css";\r\nconst label:string="🧵";createRoot(document.getElementById("root")!).render(<main><article>Résumé</article><button data-index="0">{label}</button></main>)',
  );
  const css =
    "/* 🧵 */\r\narticle { width:calc(100% - 4px);height:40px;padding:4px;border-radius:3px;justify-self:start }";
  await write("app.css", css);
  const { runtime, launch, live, frame, button } = await studio(t, root);
  await button("Review dev").waitFor();
  const ask = runtime.agent;
  await ask("connect");
  await launch();
  await live.getByRole("button", { name: "Edit", exact: true }).click();
  await frame.locator("article").click();
  const { instance } = await ask("get_selection");
  await assert.rejects(
    ask("explain_property", { instance, property: "width" }),
    /DYNAMIC_SOURCE/,
  );
  for (const property of [
    "height",
    "padding",
    "border-radius",
    "justify-self",
    "text",
  ]) {
    const result = await ask("explain_property", { instance, property });
    assert.equal(result.affected, 1);
    assert.equal(result.editable, false);
  }
  await live.getByLabel("Inspect property").selectOption("height");
  await button("Explain source").click();
  const source = live.getByRole("region", { name: "Source" });
  await source.getByText(/app.css/).waitFor();
  assert.ok(
    (await source.innerText()).includes(
      "line 2 [" + css.indexOf("40px") + ", " + (css.indexOf("40px") + 4) + ")",
    ),
  );
  await frame.locator("button").click();
  const selected = await ask("get_selection");
  assert.equal(selected.identity, "uncertain");
  await assert.rejects(
    ask("explain_property", { instance: selected.instance, property: "text" }),
    /AMBIGUOUS_SOURCE/,
  );
});

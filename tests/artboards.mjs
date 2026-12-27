import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fixture, studio } from "./live-support.mjs";

test(
  "virtual artboards isolate registered states, bound frames, release offscreen views and focus the chosen width",
  { timeout: 120000 },
  async (t) => {
    const f = await fixture(t);
    const state = await mkdtemp(join(tmpdir(), "boards-"));
    t.after(() => rm(state, { recursive: true, force: true }));
    await f.write("development.mjs", await readFile("runtime/development.mjs"));
    const rows = Array.from({ length: 12 }, (_, i) => ({
      id: "p.case" + i,
      fixture: "case" + i,
      kind: "fixture",
      expected: "case" + i,
      data: "case" + i,
    }));
    await f.write(
      "main.jsx",
      `import {installCases} from "./development.mjs";
const root=document.getElementById("root");
root.innerHTML='<article data-quil-evidence="ready">Ready</article><input />';
const label=root.querySelector("article");
if(location.pathname==="/empty")history.replaceState(null,"","/redirected");
installCases("payments",${JSON.stringify(rows)},{
 read:()=>label.dataset.quilEvidence,
 render({data}){label.dataset.quilEvidence=data==="case1"?"bad":data;label.textContent=data;return true;},
 restore(old){label.dataset.quilEvidence=old;label.textContent="Ready";return true;}
});`,
    );
    const { runtime, live, frame, launch, button, page, errors } = await studio(
      t,
      f.root,
      { state },
    );
    await button("Review dev").waitFor();
    await runtime.agent("connect");
    const { files } = await runtime.agent("get_context");
    const dependencies = [
      {
        path: "main.jsx",
        revision: files.find((f) => f.path === "main.jsx").revision,
      },
    ];
    const scenarios = rows.map(({ data, ...r }, i) => ({
      ...r,
      route: i === 11 ? "/other" : "/",
      scope: "page",
      adapter: "payments",
      label: "Fixture " + i,
      dependencies,
    }));
    await runtime.agent("register_scenarios", { scenarios });
    await launch();
    await live.getByText("Fixture 0", { exact: true }).waitFor();
    await frame.locator("input").fill("keep me");
    await button("Artboards").click();
    const dialog = page.getByRole("dialog", { name: "Artboards", exact: true });
    const frames = dialog.locator("iframe");
    const visible = dialog.locator(".board-scroll");
    await dialog.getByText("36 views").waitFor();
    await visible.getByText("Shown").first().waitFor();
    await dialog.getByLabel("Artboard state").selectOption("");
    const first = frames.first();
    await dialog
      .getByRole("button", { name: "Open", exact: true })
      .first()
      .waitFor();
    await page.waitForFunction(
      () =>
        document.querySelector(".board-pane iframe")?.style.visibility ===
        "visible",
    );
    assert.equal(await frames.count(), 3);
    const scale = await first.evaluate(
      (el) => el.getBoundingClientRect().width / el.parentElement.clientWidth,
    );
    assert.ok(scale > 0 && scale <= 1.001, scale);
    await dialog.getByLabel("Compare route").selectOption("/other");
    await dialog.getByText("6 views").waitFor();
    await page.setViewportSize({ width: 1280, height: 820 });
    await visible.evaluate((el) => (el.scrollTop = 100));
    await page.waitForFunction(
      () => document.querySelectorAll(".board-pane iframe").length === 6,
    );
    await page.setViewportSize({ width: 820, height: 700 });
    await page.waitForFunction(
      () => document.querySelectorAll(".board-pane iframe").length <= 3,
    );
    await page.setViewportSize({ width: 1280, height: 720 });
    await visible.evaluate((el) => (el.scrollTop = 0));
    await dialog
      .locator('iframe[title^="Artboard /other"]')
      .first()
      .waitFor({ state: "attached" });
    await dialog.getByLabel("Compare route").selectOption("");
    await dialog.getByLabel("Artboard state").selectOption("*");
    await dialog.getByText("36 views").waitFor();
    await page.evaluate(() => {
      window.peak = 0;
      window.check = new MutationObserver(
        () =>
          (window.peak = Math.max(
            window.peak,
            document.querySelectorAll(".board-pane iframe").length,
          )),
      );
      window.check.observe(document.body, { childList: true, subtree: true });
    });
    await visible.evaluate((el) => (el.scrollTop = el.scrollHeight));
    await visible.getByText("Fixture 10", { exact: true }).first().waitFor();
    assert.equal(await dialog.locator('iframe[title$=" Default"]').count(), 0);
    await visible.getByText("Shown").first().waitFor();
    assert.ok((await frames.count()) <= 6);
    await dialog.getByLabel("Artboard state").selectOption("p.case0");
    const card = dialog.locator(".board").first();
    await card.getByText("Shown").waitFor();
    await dialog.locator(".board").nth(2).getByText("Shown").waitFor();
    assert.equal(await dialog.getByText("Shown").count(), 3);
    assert.equal(
      await card.frameLocator("iframe").locator("article").textContent(),
      "case0",
    );
    assert.equal(await frame.locator("article").textContent(), "Ready");
    await card
      .frameLocator("iframe")
      .locator("article")
      .evaluate((el) => (el.dataset.quilEvidence = "changed"));
    await card.getByText("State unavailable").waitFor();
    await dialog.getByLabel("Artboard state").selectOption("p.case1");
    await card.getByText("State unavailable").waitFor();
    assert.equal(await card.locator("iframe").count(), 0);
    await card.getByText("Retry").click();
    await card.getByText("State unavailable").waitFor();
    assert.ok(await page.evaluate(() => window.peak <= 6));
    await button("Back to preview").click();
    await dialog.waitFor({ state: "detached" });
    assert.equal(await page.locator(".board-pane iframe").count(), 0);
    assert.equal(await frame.locator("input").inputValue(), "keep me");
    await button("Artboards").click();
    await dialog.getByRole("button", { name: "/empty", exact: true }).click();
    await dialog.getByText("Route changed").first().waitFor();
    await dialog.getByRole("button", { name: "/other", exact: true }).click();
    await dialog.locator(".board").nth(2).getByText("Open").click();
    await dialog.waitFor({ state: "detached" });
    await live.getByText("Live", { exact: true }).waitFor();
    assert.deepEqual(
      await frame
        .locator("article")
        .evaluate(() => [innerWidth, location.pathname]),
      [390, "/other"],
    );
    assert.deepEqual(errors, []);
  },
);

test(
  "artboards cannot interrupt an active live adjustment or authorize edits",
  { timeout: 90000 },
  async (t) => {
    const f = await fixture(t);
    const source =
      'import React from "react";import {createRoot} from "react-dom/client";createRoot(document.getElementById("root")).render(<main><article style={{padding:16}}>Adjust</article></main>)';
    await f.write("main.jsx", source);
    const { live, frame, launch, button, page } = await studio(t, f.root);
    await launch();
    await live.getByRole("button", { name: "Edit", exact: true }).click();
    await frame.locator("article").click();
    await live.getByLabel("Size property").selectOption("padding");
    await button("Adjust padding live").click();
    await live
      .getByRole("region", { name: "Live padding adjustment" })
      .getByRole("button", { name: "This instance", exact: true })
      .click();
    const field = live.getByLabel("Live padding in pixels");
    await field.fill("24");
    assert.ok(await button("Artboards").isDisabled());
    assert.equal(await page.locator(".board-pane").count(), 0);
    await field.press("Escape");
    await button("Artboards").click();
    await page.waitForFunction(
      () => document.querySelectorAll(".board-pane iframe").length === 3,
    );
    await page.keyboard.press("Escape");
    await page.locator(".boards").waitFor({ state: "detached" });
    assert.equal(await readFile(join(f.root, "main.jsx"), "utf8"), source);
    assert.equal(
      await frame
        .locator("article")
        .evaluate((el) => getComputedStyle(el).paddingTop),
      "16px",
    );
  },
);

test(
  "direct scaled board selection isolates drafts and publishes exactly the chosen edit",
  { timeout: 90000 },
  async (t) => {
    const f = await fixture(t);
    const source =
      'import React from "react";import {createRoot} from "react-dom/client";createRoot(document.getElementById("root")).render(<main><input data-quil-preserve="filter"/><article style={{padding:16}}>Direct</article></main>)';
    await f.write("main.jsx", source);
    const { page, frame, button, launch, errors } = await studio(t, f.root);
    await launch();
    await frame.locator("input").fill("primary");
    await button("Artboards").click();
    const dialog = page.locator(".boards");
    const card = dialog.locator(".board").nth(2);
    const doc = card.frameLocator("iframe");
    await card.locator(".board-pick").waitFor();
    const target = await doc.locator("article").boundingBox();
    await page.mouse.click(
      target.x + target.width / 2,
      target.y + target.height / 2,
    );
    await dialog.getByLabel("Size property").selectOption("padding");
    await dialog.getByText("Adjust padding live", { exact: true }).click();
    await dialog
      .getByRole("region", { name: "Live padding adjustment" })
      .getByText("This instance", { exact: true })
      .click();
    const field = dialog.getByLabel("Live padding in pixels");
    await field.fill("24");
    await page.waitForFunction(() =>
      document.querySelector(
        ".boards .board[data-editing=true] .inspect-outline",
      ),
    );
    assert.ok(await button("Back to preview").isDisabled());
    assert.ok(await dialog.getByLabel("Compare route").isDisabled());
    assert.ok(await dialog.locator(".board-pick").first().isDisabled());
    await doc.locator("article").evaluate(
      (el) =>
        new Promise((resolve, reject) => {
          const check = () =>
            getComputedStyle(el).paddingTop === "24px"
              ? resolve()
              : requestAnimationFrame(check);
          check();
          setTimeout(() => reject(Error("No live preview")), 4000);
        }),
    );
    assert.equal(
      await frame
        .locator("article")
        .evaluate((el) => getComputedStyle(el).paddingTop),
      "16px",
    );
    assert.equal(await frame.locator("input").inputValue(), "primary");
    await field.press("Enter");
    await dialog.getByText("Undo adjustment", { exact: true }).waitFor();
    assert.equal(
      await readFile(join(f.root, "main.jsx"), "utf8"),
      source.replace("padding:16", "padding:24"),
    );
    await button("Back to preview").click();
    // An authored module save may trigger a full Vite reload.
    await frame
      .locator('input[data-quil-preserve="filter"]')
      .evaluate(async (el) => {
        const end = performance.now() + 4500;
        while (el.value !== "primary" && performance.now() < end)
          await new Promise((r) => setTimeout(r, 50));
      });
    assert.equal(await frame.locator("input").inputValue(), "primary");
    assert.equal(
      await frame
        .locator("article")
        .evaluate((el) => getComputedStyle(el).paddingTop),
      "24px",
    );
    assert.deepEqual(errors, []);
  },
);

for (const action of [
  "size",
  "padding",
  "text",
  "cancel",
  "decline shared",
  "missing scope",
  "wrong scope",
  "lost evidence",
  "stale registry",
])
  test(
    "registered state activates automatically · " + action,
    { timeout: 90000 },
    async (t) => {
      const f = await fixture(t);
      const state = await mkdtemp(join(tmpdir(), "quil-board-state-"));
      t.after(() => rm(state, { recursive: true, force: true }));
      await f.write(
        "development.mjs",
        await readFile("runtime/development.mjs"),
      );
      const source =
        action === "size"
          ? 'import React from "react";export function Card(){return <main style={{width:400}}><article>Ready</article></main>}'
          : 'import React from "react";export function Card(){return <main style={{width:400}}><article style={{padding:16}}>Ready</article></main>}';
      await f.write("Card.jsx", source);
      await f.write("evidence.js", "export const evidence=1;");
      await f.write(
        "main.jsx",
        `import React from "react";import {createRoot} from "react-dom/client";import {Card} from "./Card";import {installCases} from "./development.mjs";
 const marker=document.createElement("span");marker.dataset.quilEvidence="ready";document.body.append(marker);
 createRoot(document.getElementById("root")).render(<Card/>);
 installCases("billing",[{id:"billing.empty",kind:"fixture",fixture:"empty",expected:"empty",data:"empty"}],{
 read:()=>marker.dataset.quilEvidence,
 render({data}){marker.dataset.quilEvidence=data;marker.textContent="Empty";return true},
 restore(old){marker.dataset.quilEvidence=old;marker.textContent="";return true}
 });`,
      );
      const { runtime, live, page, launch, button, errors } = await studio(
        t,
        f.root,
        { state },
      );
      await button("Review dev").waitFor();
      await runtime.agent("connect");
      const { files } = await runtime.agent("get_context");
      const dependency =
        action === "stale registry" ? "evidence.js" : "main.jsx";
      await runtime.agent("register_scenarios", {
        scenarios: [
          {
            id: "billing.empty",
            scope: "page",
            kind: "fixture",
            adapter: "billing",
            fixture: "empty",
            label: "Empty billing",
            expected: "empty",
            route: "/",
            dependencies: [
              {
                path: dependency,
                revision: files.find((x) => x.path === dependency).revision,
              },
            ],
          },
        ],
      });
      await launch();
      await live.getByText("Empty billing", { exact: true }).waitFor();
      await button("Artboards").click();
      const dialog = page.locator(".boards");
      await dialog.getByLabel("Artboard state").selectOption("billing.empty");
      const card = dialog.locator(".board").nth(1);
      await card.getByText("Shown").waitFor();
      const doc = card.frameLocator("iframe");
      const target = await doc.locator("article").boundingBox();
      await page.mouse.click(
        target.x + target.width / 2,
        target.y + target.height / 2,
      );
      let confirmed = false;
      page.once("dialog", async (d) => {
        assert.match(d.message(), /shared/);
        confirmed = true;
        if (action === "decline shared") await d.dismiss();
        else await d.accept();
      });
      if (action !== "size") {
        const text = action === "text";
        const prop = text ? "text" : "padding";
        await dialog.getByLabel("Size property").selectOption(prop);
        const command = async (kind, trigger) => {
          const pending = page.waitForResponse((r) => {
            if (!r.url().endsWith("/rpc") || r.request().method() !== "POST")
              return false;
            const data = r.request().postDataJSON();
            return data[0] === "command" && JSON.parse(data[2]).action === kind;
          });
          await trigger();
          return (await pending).json();
        };
        const prepared = await command("capabilities", () =>
          dialog.getByText("Adjust " + prop + " live", { exact: true }).click(),
        );
        assert.equal(prepared.ok, true, JSON.stringify(prepared));
        assert.deepEqual(prepared.value.scopes, ["global"]);
        assert.equal(
          await dialog.getByText("Only this state", { exact: true }).count(),
          0,
        );
        if (action === "decline shared") {
          await dialog.getByText("Edit shared source", { exact: true }).click();
          assert.ok(confirmed);
          assert.equal(
            await dialog.getByLabel("Live padding in pixels").count(),
            0,
          );
          assert.equal(
            await readFile(join(f.root, "Card.jsx"), "utf8"),
            source,
          );
          return;
        }
        if (action.endsWith("scope")) {
          await page.route("**/rpc", (route) => {
            const req = route.request();
            if (req.method() === "POST") {
              const data = req.postDataJSON();
              if (data[0] === "command") {
                const item = JSON.parse(data[2]);
                if (item.action === "begin") {
                  assert.equal(item.sharedState, "billing.empty");
                  if (action === "missing scope") delete item.sharedState;
                  else item.sharedState = "billing.other";
                  data[2] = JSON.stringify(item);
                  return route.continue({ postData: JSON.stringify(data) });
                }
              }
            }
            return route.continue();
          });
        }
        const started = await command("begin", () =>
          dialog.getByText("Edit shared source", { exact: true }).click(),
        );
        assert.ok(confirmed);
        if (action.endsWith("scope")) {
          assert.equal(
            started.value?.state,
            "rejected",
            JSON.stringify(started),
          );
          assert.equal(started.value.error.code, "STALE_TARGET");
          assert.equal(
            await readFile(join(f.root, "Card.jsx"), "utf8"),
            source,
          );
          return;
        }
        assert.equal(started.value?.state, "editing", JSON.stringify(started));
        const field = dialog.getByLabel(
          text ? "Live text value" : "Live padding in pixels",
        );
        const update = await command("update", () =>
          field.fill(text ? "New & safe" : "24"),
        );
        assert.equal(update.value?.state, "editing", JSON.stringify(update));
        const el = doc.locator("article");
        assert.equal(
          await el.evaluate(
            (n, text) =>
              text ? n.textContent : getComputedStyle(n).paddingTop,
            text,
          ),
          text ? "New & safe" : "24px",
        );
        assert.equal(await readFile(join(f.root, "Card.jsx"), "utf8"), source);
        if (action === "cancel" || action === "padding") {
          for (const value of ["27", "31", "24"]) {
            const result = await command("update", () => field.fill(value));
            assert.equal(
              result.value?.state,
              "editing",
              JSON.stringify(result),
            );
            assert.equal(
              await el.evaluate((n) => getComputedStyle(n).paddingTop),
              value + "px",
            );
          }
          if (action === "cancel") {
            const cancelled = await command("cancel", () =>
              dialog
                .getByText("Cancel padding adjustment", { exact: true })
                .click(),
            );
            assert.equal(
              cancelled.value?.state,
              "unchanged",
              JSON.stringify(cancelled),
            );
            assert.equal(
              await el.evaluate((n) => getComputedStyle(n).paddingTop),
              "16px",
            );
            assert.equal(
              await readFile(join(f.root, "Card.jsx"), "utf8"),
              source,
            );
            assert.equal(
              await dialog
                .getByText("Undo adjustment", { exact: true })
                .count(),
              0,
            );
            return;
          }
        }
        if (action === "lost evidence" || action === "stale registry") {
          if (action === "lost evidence")
            await doc
              .locator("[data-quil-evidence]")
              .evaluate((n) => (n.dataset.quilEvidence = "missing"));
          else await f.write("evidence.js", "export const evidence=2;");
          const apply = dialog.getByText("Apply padding", { exact: true });
          if (action === "stale registry") {
            const denied = await command("commit", () => apply.click());
            assert.ok(
              !denied.ok ||
                ["unchanged", "blocked", "rejected", "failed"].includes(
                  denied.value?.state,
                ),
              JSON.stringify(denied),
            );
          } else if ((await apply.isVisible()) && (await apply.isEnabled())) {
            await apply.click({ timeout: 1100 }).catch((error) => {
              if (error.name !== "TimeoutError") throw error;
            });
          }
          await page.waitForFunction(
            () =>
              !document.querySelector(
                '.boards .live-padding[data-state="editing"]',
              ),
          );
          assert.equal(
            await readFile(join(f.root, "Card.jsx"), "utf8"),
            source,
          );
          return;
        }
        const saved = await command("commit", () =>
          dialog.getByText("Apply " + prop, { exact: true }).click(),
        );
        assert.ok(
          ["saved-unverified", "verified", "verifying"].includes(
            saved.value?.state,
          ),
          JSON.stringify(saved),
        );
        const expected = text
          ? source.replace("Ready", "New &amp; safe")
          : source.replace("padding:16", "padding:24");
        assert.equal(
          await readFile(join(f.root, "Card.jsx"), "utf8"),
          expected,
        );
        assert.deepEqual(errors, []);
        return;
      }
      await dialog.getByLabel("New size in pixels").fill("230");
      await dialog.getByText("Choose where to apply", { exact: true }).click();
      assert.equal(
        await dialog.getByText("This instance", { exact: true }).count(),
        0,
      );
      await dialog.getByText("Edit shared source", { exact: true }).click();
      await dialog.getByText("Undo size change", { exact: true }).waitFor();
      assert.equal(
        await readFile(join(f.root, "Card.jsx"), "utf8"),
        source.replace("<article>", "<article style={{width: 230}}>"),
      );
      assert.deepEqual(errors, []);
    },
  );

test(
  "primary preview restores unique search controls and opt-ins after a full reload",
  { timeout: 60000 },
  async (t) => {
    const f = await fixture(t);
    await f.write(
      "main.jsx",
      `import React from "react";import {createRoot} from "react-dom/client";
    createRoot(document.getElementById("root")).render(<main>
      <input data-quil-preserve="query" type="search"/>
      <textarea data-quil-preserve="notes"/>
      <input/><input type="password" data-quil-preserve="account"/>
      <input data-quil-private="" data-quil-preserve="private"/>
      <input data-quil-preserve="duplicate"/><input data-quil-preserve="duplicate"/>
      <input type="search" name="products"/><input id="filter"/>
      <input type="search" name="products-private" data-quil-private=""/>
      <input type="search" id="token"/><input name="notes"/>
    </main>)`,
    );
    const { frame, page, launch, errors } = await studio(t, f.root);
    await launch();
    const controls = frame.locator("input,textarea");
    for (let i = 0; i < 12; i++) await controls.nth(i).fill("draft" + i);
    const navigated = page.waitForEvent("framenavigated", {
      predicate: (child) => child.parentFrame() === page.mainFrame(),
    });
    await controls.first().evaluate(() => {
      setTimeout(() => location.reload(), 0);
    });
    const child = await navigated;
    await child.waitForFunction(
      () => document.querySelector("textarea")?.value === "draft1",
    );
    assert.deepEqual(
      await controls.evaluateAll((nodes) => nodes.map((n) => n.value)),
      ["draft0", "draft1", "", "", "", "", "", "draft7", "draft8", "", "", ""],
    );
    assert.deepEqual(errors, []);
  },
);

for (const change of ["same", "version", "route", "failure"])
  test(
    "React checkpoint on reload · " + change,
    { timeout: 60000 },
    async (t) => {
      const f = await fixture(t);
      await f.write(
        "main.jsx",
        `import React,{useState,useEffect} from "react";import {createRoot} from "react-dom/client";
  const reload=performance.getEntriesByType("navigation")[0].type==="reload";
  function Demo(){
    const [tab,setTab]=useState("Overview");
    useEffect(()=>{
      window.__quilReload={
        key:reload&&${change === "version"}?"catalog.v2":"catalog.v1",
        save(){if(${change === "failure"})throw Error("unavailable");return tab},
        restore(value){if(value==="Items")setTab(value)}
      };
      return ()=>{delete window.__quilReload}
    },[tab]);
    return <button onClick={()=>setTab("Items")}>{tab}</button>
  }
  createRoot(document.getElementById("root")).render(<Demo/>);`,
      );
      const { frame, page, launch, errors } = await studio(t, f.root);
      await launch();
      await frame.locator("button").click();
      await frame.getByText("Items").waitFor();
      const nav = page.waitForEvent("framenavigated", {
        predicate: (c) => c.parentFrame() === page.mainFrame(),
      });
      await frame.locator("button").evaluate((_, changed) => {
        setTimeout(
          () => (changed ? location.assign("/?other") : location.reload()),
          0,
        );
      }, change === "route");
      const child = await nav;
      await child.waitForFunction(() => window.__quilReload);
      if (change === "same") await frame.getByText("Items").waitFor();
      else {
        await page.waitForTimeout(3250);
        assert.equal(await frame.locator("button").textContent(), "Overview");
      }
      assert.deepEqual(errors, []);
    },
  );

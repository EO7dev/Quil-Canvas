import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, mkdir, symlink, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fixture, studio } from "./live-support.mjs";

for (const router of ["pages", "app"])
  for (const bundler of ["webpack", "turbopack"]) {
    test(
      "Next.js 16 " + router + " " + bundler + " direct artboard editing",
      { timeout: 150000 },
      async (t) => {
        const { root, write, pkg } = await fixture(t, { missing: true });
        await symlink(
          process.env.QUIL_NEXT_MODULES ?? join(process.cwd(), "node_modules"),
          join(root, "node_modules"),
          "dir",
        );
        await write(
          "package.json",
          JSON.stringify({
            ...JSON.parse(pkg),
            scripts: { dev: "next dev --" + bundler },
            dependencies: { next: "*", react: "*", "react-dom": "*" },
          }),
        );
        await mkdir(join(root, router));
        if (router === "app")
          await write(
            "app/layout.jsx",
            "export default function Layout({children}){return <html><body>{children}</body></html>}",
          );
        const file = router === "app" ? "app/page.jsx" : "pages/index.jsx";
        const code =
          "export default function Home(){return <main style={{width:400}}><article>Ready</article></main>}";
        await write(file, code);
        const { page, button, launch, errors } = await studio(t, root);
        page.setDefaultTimeout(40000);
        await launch();
        await button("Artboards").click();
        const dialog = page.locator(".boards");
        const card = dialog.locator(".board").nth(1);
        await card.locator(".board-pick").waitFor();
        const doc = card.frameLocator("iframe");
        const chunks = await doc
          .locator("script[src]")
          .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("src")));
        assert.ok(
          chunks.some((path) => path.toLowerCase().includes(bundler)),
          JSON.stringify(chunks),
        );
        const target = await doc.locator("article").boundingBox();
        await page.mouse.click(
          target.x + target.width / 2,
          target.y + target.height / 2,
        );
        await dialog.getByLabel("New size in pixels").fill("230");
        await dialog
          .getByText("Choose where to apply", { exact: true })
          .click();
        await dialog.getByText("This instance", { exact: true }).click();
        await dialog.getByText("Undo size change", { exact: true }).waitFor();
        assert.equal(
          await readFile(join(root, file), "utf8"),
          code.replace("<article>", "<article style={{width: 230}}>"),
        );
        // Next can replace the document while the development server rebuilds.
        // Reacquire the exact board on each sample without resubmitting the edit.
        const until = Date.now() + 25000;
        let rendered = false;
        while (Date.now() < until) {
          try {
            const width = await card
              .frameLocator("iframe")
              .locator("article")
              .evaluate((el) => el.getBoundingClientRect().width, undefined, {
                timeout: 1200,
              });
            if (
              width === 230 &&
              (await card.locator(".board-pick").isVisible())
            ) {
              rendered = true;
              break;
            }
          } catch (e) {
            if (
              !/detached|context was destroyed|Timeout|navigation/i.test(
                e.message,
              )
            )
              throw e;
          }
          await page.waitForTimeout(120);
        }
        assert.ok(rendered, await dialog.innerText());
        // Rebinding only the frame must still verify the original source receipt.
        await dialog.getByText("Saved · Live value matches", {exact:true}).waitFor({timeout: 24000});
        assert.deepEqual(errors, []);
      },
    );
  }

for (const router of ["pages", "app"])
  for (const bundler of ["webpack", "turbopack"])
    for (const prop of ["padding", "text"])
      test(
        `Next registered ${router} ${bundler} ${prop}`,
        { timeout: 135000 },
        async (t) => {
          const { root, write, pkg } = await fixture(t, { missing: true });
          await symlink(
            process.env.QUIL_NEXT_MODULES ??
              join(process.cwd(), "node_modules"),
            join(root, "node_modules"),
            "dir",
          );
          await write(
            "package.json",
            JSON.stringify({
              ...JSON.parse(pkg),
              scripts: { dev: "next dev --" + bundler },
              dependencies: { next: "*", react: "*", "react-dom": "*" },
            }),
          );
          await mkdir(join(root, router));
          if (router === "app")
            await write(
              "app/layout.jsx",
              "export default function Layout({children}){return <html><body>{children}</body></html>}",
            );

          const state = await mkdtemp(join(tmpdir(), "quil-next-state-"));
          t.after(() => rm(state, { recursive: true, force: true }));
          await write(
            "development.mjs",
            await readFile("runtime/development.mjs"),
          );
          const code =
            'import React from "react";export function Card({state}){if(state==="billing.empty")return <main style={{width:400}}><article style={{padding:16}}>Empty bill</article></main>;return <main style={{width:400}}><article style={{padding:16}}>Default bill</article></main>}';
          await write("Card.jsx", code);
          const file = router === "app" ? "app/page.jsx" : "pages/index.jsx";
          await write(
            file,
            `"use client";
import React,{useEffect,useState} from "react";
import {Card} from "../Card";
import {installCases} from "../development.mjs";
export default function Home(){
const [state,setState]=useState("ready");
useEffect(()=>installCases("billing",[{id:"billing.empty",kind:"fixture",fixture:"empty",expected:"billing.empty",data:"billing.empty"}],{
 read:()=>"ready",
 render({data}){setState(data);return true},
 restore(old){setState(old);return true}
}),[]);
return <><span data-quil-evidence={state}>Billing</span><Card state={state}/></>
}`,
          );
          const { runtime, page, button, launch, live, frame, errors } =
            await studio(t, root, { state });
          page.setDefaultTimeout(25000);
          await button("Review dev").waitFor();
          await runtime.agent("connect");
          const { files } = await runtime.agent("get_context");
          await runtime.agent("register_scenarios", {
            scenarios: [
              {
                id: "billing.empty",
                scope: "page",
                kind: "fixture",
                adapter: "billing",
                fixture: "empty",
                label: "Empty billing",
                expected: "billing.empty",
                route: "/",
                dependencies: [
                  {
                    path: file,
                    revision: files.find((x) => x.path === file).revision,
                  },
                ],
              },
            ],
          });
          await launch();
          await live.getByText("Empty billing", { exact: true }).waitFor();
          await button("Artboards").click();
          const dialog = page.locator(".boards");
          await dialog
            .getByLabel("Artboard state")
            .selectOption("billing.empty");
          const card = dialog.locator(".board").nth(1);
          await card.getByText("Shown").waitFor();
          const doc = card.frameLocator("iframe");
          const article = doc.locator("article");
          assert.equal(await article.textContent(), "Empty bill");
          const target = await article.boundingBox();
          await page.mouse.click(
            target.x + target.width / 2,
            target.y + target.height / 2,
          );
          await dialog.getByLabel("Size property").selectOption(prop);
          await dialog
            .getByText("Adjust " + prop + " live", { exact: true })
            .click();
          await dialog.getByText("Only this state", { exact: true }).click();
          const text = prop === "text";
          await dialog
            .getByLabel(text ? "Live text value" : "Live padding in pixels")
            .fill(text ? "No invoices" : "24");
          const expected = text
            ? code.replace("Empty bill", "No invoices")
            : code.replace("padding:16", "padding:24");
          const response = page.waitForResponse(
            (r) =>
              r.url().endsWith("/rpc") &&
              r.request().method() === "POST" &&
              r.request().postDataJSON()[0] === "command" &&
              JSON.parse(r.request().postDataJSON()[2]).action === "commit",
          );
          await dialog.getByText("Apply " + prop, { exact: true }).click();
          const result = await (await response).json();
          assert.ok(
            ["saved-unverified", "verified", "verifying"].includes(
              result.value?.state,
            ),
            JSON.stringify(result),
          );
          assert.equal(
            await readFile(join(root, "Card.jsx"), "utf8"),
            expected,
          );
          await button("Back to preview").click();
          await button("Refresh").click();
          await live.getByText("Live", { exact: true }).waitFor();
          assert.deepEqual(
            await frame
              .locator("article")
              .evaluate((n) => [n.textContent, getComputedStyle(n).paddingTop]),
            ["Default bill", "16px"],
          );
          await button("Artboards").click();
          await dialog
            .getByLabel("Artboard state")
            .selectOption("billing.empty");
          await card.getByText("Shown").waitFor();
          assert.deepEqual(
            await article.evaluate((n) => [
              n.textContent,
              getComputedStyle(n).paddingTop,
            ]),
            text ? ["No invoices", "16px"] : ["Empty bill", "24px"],
          );
          assert.deepEqual(errors, []);
        },
      );

import { test } from "node:test";
import assert from "node:assert/strict";
import { fixture, studio } from "./live-support.mjs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
const cases = [
  [
    "CSS module",
    'import s from "./card.module.css";',
    "<article className={s.card}>Pay</article>",
    "card.module.css",
    ".card {width:120px}",
  ],
  [
    "styled-components",
    'import styled from "styled-components";const Card=styled.article`width:120px;`;',
    "<Card>Pay</Card>",
  ],
  [
    "Emotion",
    'import styled from "@emotion/styled";const Card=styled.article({width:"120px"});',
    "<Card>Pay</Card>",
  ],
  [
    "Tailwind",
    'import "./app.css";',
    '<article className="w-[60px] md:w-[120px]">Pay</article>',
    "app.css",
    '@import "tailwindcss/utilities.css" layer(utilities) source(none); @source "./main.jsx"; @theme {--breakpoint-md:768px;}',
  ],
];
for (const [name, imports, jsx, file, css] of cases)
  test(name + " edits authored width", async (t) => {
    const { root, write } = await fixture(t);
    const code =
      'import React from "react";import {createRoot} from "react-dom/client";' +
      imports +
      'createRoot(document.getElementById("root")).render(' +
      jsx +
      ")";
    await write("main.jsx", code);
    if (file) await write(file, css);
    if (name === "Tailwind")
      await write(
        "vite.config.mjs",
        'import tw from "@tailwindcss/vite";export default {plugins:[tw()]}',
      );
    const { button, live, frame, launch, page, errors } = await studio(t, root);
    await launch();
    await live.getByRole("button", { name: "Edit", exact: true }).click();
    await frame.locator("article").click();
    await button("Explain source").click();
    const display = live.locator(".inspect-source");
    await display
      .getByText(/mounted|[A-Z_]{3,}/)
      .first()
      .waitFor();
    assert.match(await display.innerText(), /120px/);
    await live.getByLabel("New size in pixels").fill("158");
    await button("Choose where to apply").click();
    await button(
      name === "Tailwind" ? "This instance" : "Across the product",
    ).click();
    await button("Undo size change").waitFor();
    const module = name === "CSS module";
    assert.equal(
      await readFile(join(root, module ? file : "main.jsx"), "utf8"),
      (module ? css : code).replace("120px", "158px"),
    );
    const preview = await page.context().browser().newPage();
    const origin = new URL(await live.locator("iframe").getAttribute("src"))
      .origin;
    await preview.goto(origin);
    await preview.waitForFunction(
      () => document.querySelector("article")?.offsetWidth === 158,
      null,
      { timeout: 5000 },
    );
    if (name === "Tailwind") {
      await preview.setViewportSize({ width: 600, height: 600 });
      assert.equal(
        await preview.locator("article").evaluate((el) => el.offsetWidth),
        60,
      );
    }
    await preview.close();
    assert.deepEqual(errors, []);
  });

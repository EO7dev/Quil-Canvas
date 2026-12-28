import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fixture, studio } from "./live-support.mjs";

test(
  "D01 · operate a mounted app, select inside its open overlay and preserve unrelated views",
  { timeout: 60000 },
  async (t) => {
    const f = await fixture(t);
    const source =
      'import React,{useState} from "react";import {createRoot} from "react-dom/client";function Page(){const [open,set]=useState(false);return <main><button onClick={()=>set(true)}>Details</button>{open&&<article style={{padding:16}} onClick={()=>set(false)}>Invoice</article>}</main>}createRoot(document.getElementById("root")).render(<Page/>);';
    await f.write("main.jsx", source);
    const { page, button, launch, errors, frame } = await studio(t, f.root);
    await launch();
    await button("Artboards").click();
    const board = page.locator(".board").nth(2);
    const doc = board.frameLocator("iframe");
    await board.locator(".board-pick").waitFor();
    await button("Interact (I)").click();
    await doc.locator("button").click();
    const article = doc.locator("article");
    await article.waitFor();
    await button("Select (V)").click();
    await board.locator(".board-pick").waitFor();
    const rect = await article.boundingBox();
    await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
    await page.locator(".boards").getByLabel("Size property").waitFor();
    assert.equal(await article.textContent(), "Invoice");
    assert.equal(await frame.locator("article").count(), 0);
    await button("Pan (H)").click();
    await button("Select (V)").click();
    assert.equal(await article.textContent(), "Invoice");
    assert.equal(await readFile(join(f.root, "main.jsx"), "utf8"), source);
    assert.deepEqual(errors, []);
  },
);

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, symlink, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fixture, studio } from "./live-support.mjs";
for (const router of ["pages", "app"])
  test("Next.js 16 " + router + " renders and maps a literal", async (t) => {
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
        scripts: { dev: "next dev" },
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
      "export default function Home(){return <main><article>Ready</article></main>}";
    await write(file, code);
    const { button, live, frame, page, errors, click, runtime } = await studio(
      t,
      root,
    );
    page.setDefaultTimeout(35000);
    await button("Review dev").waitFor();
    await runtime.agent("connect");
    await click("Review dev");
    await click("Approve and start");
    await live.waitFor();
    await frame.locator("article").waitFor();
    await live.getByText("Live", { exact: true }).waitFor();
    await live.getByRole("button", { name: "Edit", exact: true }).click();
    await frame.locator("article").click();
    await live.getByLabel("Inspect property").selectOption("text");
    await button("Explain source").click();
    await live
      .getByRole("region", { name: "Source" })
      .getByText("Ready")
      .waitFor();
    assert.equal(await readFile(join(root, file), "utf8"), code);
    await live.getByLabel("New size in pixels").fill("230");
    await button("Choose where to apply").click();
    await button("This instance").click();
    await button("Undo size change").waitFor();
    assert.match(await readFile(join(root, file), "utf8"), /width: 230/);
    // Next may replace the whole document during development updates.
    const until = Date.now() + 15000;
    let width;
    do {
      try {
        width = (await frame.locator("article").boundingBox({ timeout: 1200 }))
          ?.width;
      } catch (e) {
        if (!/navigation|detached|Timeout/.test(e.message)) throw e;
      }
      if (width !== 230) await page.waitForTimeout(100);
    } while (width !== 230 && Date.now() < until);
    assert.equal(width, 230);
    assert.deepEqual(errors, []);
  });

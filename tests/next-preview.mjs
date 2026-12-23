import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, symlink, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fixture, studio } from "./live-support.mjs";
for (const router of ["pages", "app"])
 for (const mode of ["fixed","relative","hug"])
  test("Next.js 16 " + router + " renders and persists "+mode, {timeout:120000}, async (t) => {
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
      'export default function Home(){return <main style={{width:400}}><article>Ready</article></main>}';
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
    if(mode==="fixed")await live.getByLabel("New size in pixels").fill("230");
    else {
      await live.getByLabel("Sizing mode").selectOption(mode);
      if(mode==="relative")await live.getByLabel("New size in percent").fill("50");
    }
    await button("Choose where to apply").click();
    await button("This instance").click();
    await button("Undo size change").waitFor();
    const expected=mode==="fixed"?"230":mode==="relative"?'"50%"':'"fit-content"';
    assert.equal(await readFile(join(root,file),"utf8"),code.replace("<article>","<article style={{width: "+expected+"}}>"));
    // Next may replace the whole document during development updates.
    const until = Date.now() + 15000;
    const expectedCss=mode==="fixed"?"230px":mode==="relative"?"50%":"fit-content";
    const valid=(sample)=>sample?.typed===expectedCss&&sample.width>0&&
      (mode==="hug"?sample.width<400:Math.abs(sample.width-(mode==="fixed"?230:200))<=0.5);
    let sample;
    do {
      // CSS intent and geometry must be sampled from the same mounted
      // element in the same browser task. Pages Router can reload the
      // document between two independent Playwright requests.
      sample=undefined;
      try {
        sample=await frame.locator("article").evaluate(el=>({
          typed:el.computedStyleMap().get("width").toString(),
          width:el.getBoundingClientRect().width
        }),undefined,{timeout:1200});
      } catch (e) {
        if (!/navigation|detached|Timeout|Execution context was destroyed/.test(e.message)) throw e;
      }
      if(!valid(sample))await page.waitForTimeout(100);
    } while(!valid(sample)&&Date.now()<until);
    assert.ok(valid(sample),JSON.stringify(sample));
    const fresh=await page.context().browser().newPage();
    try{
      const src=await live.locator("iframe").getAttribute("src");
      await fresh.goto(new URL(src).origin);
      const result=await fresh.locator("article").evaluate(el=>({
        typed:el.computedStyleMap().get("width").toString(),
        width:el.getBoundingClientRect().width
      }));
      assert.ok(valid(result),JSON.stringify(result));
    }finally{await fresh.close();}
    await button("Undo size change").click();
    await live.getByText("Change undone").waitFor();
    assert.equal(await readFile(join(root,file),"utf8"),code);
    assert.deepEqual(errors, []);
  });

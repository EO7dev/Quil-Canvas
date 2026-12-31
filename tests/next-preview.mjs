import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, symlink, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fixture, studio } from "./live-support.mjs";
const cycles=Number(process.env.QUIL_NEXT_CYCLES??1);
if(!Number.isInteger(cycles)||cycles<1||cycles>50)throw Error("Invalid cycle count");
for(let cycle=1;cycle<=cycles;cycle++)
for (const bundler of ["webpack","turbopack"])
 for (const router of ["pages", "app"])
 for (const mode of ["fixed","relative","hug"])
  test("Next.js 16 " + bundler + " " + router + " renders and persists "+mode+(cycles===1?"":" cycle "+cycle), {timeout:120000}, async (t) => {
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
        scripts: { dev: bundler==="turbopack"&&mode==="fixed" ? (router==="pages"?"next dev":"next dev --turbo") : "next dev --"+bundler },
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
    const mounted=router==="pages"&&mode==="fixed";
    if(mounted)await write("next.config.js",'module.exports={basePath:"/docs",trailingSlash:true}');
    const stages=[];
    const { button, live, frame, page, errors, click, runtime } = await studio(
      t,
      root, {trace:e=>stages.push(e)},
    );
    // Keep a bounded, redacted failure trace without request bodies or URLs.
    const failures=[];
    page.on("response",r=>{
      if (r.status()>=400&&failures.length<12)failures.push([r.request().resourceType(),r.status()]);
    });
    page.setDefaultTimeout(60000);
    await button("Review dev").waitFor();
    await runtime.agent("connect");
    await click("Review dev");
    await click("Approve and start");
    await live.waitFor();
    await frame.locator("article").waitFor();
    const chunks=await frame.locator("script[src]").evaluateAll(nodes=>nodes.map(n=>n.getAttribute("src")));
    assert.equal(chunks.some(path=>/webpack(?:[-.]|\/)/.test(path)),bundler==="webpack",JSON.stringify(chunks));
    if(bundler==="turbopack")assert.ok(chunks.some(path=>/turbopack/i.test(path)),JSON.stringify(chunks));
    await live.getByText("Live", { exact: true }).waitFor();
    stages.push({stage:"live",at:performance.now()});
    await live.getByRole("button", { name: "Edit", exact: true }).click();
    await frame.locator("article").click();
    await live.getByLabel("Inspect property").selectOption("text");
    await button("Explain source").click();
    await live
      .getByRole("region", { name: "Source" })
      .getByText("Ready")
      .waitFor();
    assert.equal(await readFile(join(root, file), "utf8"), code);
    stages.push({stage:"editable",at:performance.now()});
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
    assert.ok(valid(sample),JSON.stringify({sample,failures,stages:stages.map(e=>e.stage)}));
    const fresh=await page.context().browser().newPage();
    try{
      const src=await live.locator("iframe").getAttribute("src");
      const target=new URL(src);
      assert.equal(target.pathname,mounted?"/docs/":"/");
      await fresh.goto(target.origin+target.pathname);
      const result=await fresh.locator("article").evaluate(el=>({
        typed:el.computedStyleMap().get("width").toString(),
        width:el.getBoundingClientRect().width
      }));
      assert.ok(valid(result),JSON.stringify(result));
    }finally{await fresh.close();}
    stages.push({stage:"reload",at:performance.now()});
    await button("Undo size change").click();
    await live.getByText("Change undone").waitFor();
    assert.equal(await readFile(join(root,file),"utf8"),code);
    const origin=new URL(await live.locator("iframe").getAttribute("src")).origin;
    stages.push({stage:"undo",at:performance.now()});
    await button("Stop preview").click();
    await live.waitFor({state:"detached"});
    await assert.rejects(fetch(origin,{signal:AbortSignal.timeout(2000)}));
    for(let i=0;i<100&&!stages.some(e=>e.stage==="closed");i++)await page.waitForTimeout(50);
    assert.ok(stages.some(e=>e.stage==="closed"));
    if(cycles>1)console.log("cycle-ms",bundler,cycle,JSON.stringify(Object.fromEntries(stages.map(e=>[e.stage,Math.round(e.at-stages[0].at)]))));
    assert.deepEqual(errors, []);
  });

// Provenance is not inferred from generated class strings, computed values
// or an unverified manifest. A copied marker must not authorize a write.
for (const bundler of ["webpack","turbopack"])
 for (const router of ["pages","app"])
  test("Next " + bundler + " " + router + " refuses copied CSS Module proof without writes", {timeout:120000}, async t => {
    const f = await fixture(t,{missing:true});
    await symlink(process.env.QUIL_NEXT_MODULES ?? join(process.cwd(),"node_modules"),join(f.root,"node_modules"),"dir");
    await f.write("package.json",JSON.stringify({...JSON.parse(f.pkg),scripts:{dev:"next dev --"+bundler},dependencies:{next:"*",react:"*","react-dom":"*"}}));
    await mkdir(join(f.root,router));
    if(router==="app") await f.write("app/layout.jsx","export default function Layout({children}){return <html><body>{children}</body></html>}");
    const css=".card{width:120px;height:76px;padding:8px;box-sizing:border-box;}\n";
    const file=router==="app"?"app/page.jsx":"pages/index.jsx";
    const jsx='import styles from "../card.module.css";export default function Home(){return <main style={{width:320}}><article className={styles.card}>Ready</article></main>}';
    await f.write("card.module.css",css);await f.write(file,jsx);
    const app=await studio(t,f.root);
    app.page.setDefaultTimeout(35000);
    await app.button("Review dev").waitFor();await app.runtime.agent("connect");await app.launch();
    await app.live.getByRole("button",{name:"Edit",exact:true}).click();
    await app.frame.locator("article").click();
    await app.live.getByRole("navigation",{name:"Element hierarchy"}).locator("strong").filter({hasText:/^article$/}).waitFor();
    const observed=await app.frame.locator("article").evaluate(node=>{
      const rule=[...document.styleSheets].flatMap(s=>[...s.cssRules]).find(r=>r instanceof CSSStyleRule&&node.matches(r.selectorText)&&r.style.getPropertyValue("--quil-next-rule-proof"));
      if(!rule)return null;
      const before=getComputedStyle(node).width;
      rule.parentStyleSheet.insertRule(rule.cssText,rule.parentStyleSheet.cssRules.length);
      return [before,getComputedStyle(node).width];
    });
    assert.deepEqual(observed,["120px","120px"]);
    await app.live.getByLabel("Size property").selectOption("width");
    const reply=app.page.waitForResponse(r=>{
      if(r.request().method()!=="POST"||!r.url().endsWith("/rpc"))return false;
      const tuple=r.request().postDataJSON();return Array.isArray(tuple)&&tuple[0]==="command"&&JSON.parse(tuple[2]).action==="capabilities";
    });
    await app.button("Adjust width live").click();
    const result=await (await reply).json();
    assert.equal(result.ok,false,JSON.stringify(result));
    assert.ok(["AMBIGUOUS_SOURCE","UNSUPPORTED"].includes(result.error.code),JSON.stringify(result));
    assert.equal(await readFile(join(f.root,"card.module.css"),"utf8"),css);
    assert.equal(await readFile(join(f.root,file),"utf8"),jsx);
  });

for (const router of ["pages","app"])
  test("Next turbopack "+router+" fresh route refuses invalid authored generation", {timeout:120000}, async t=>{
    const f=await fixture(t,{missing:true});
    await symlink(process.env.QUIL_NEXT_MODULES??join(process.cwd(),"node_modules"),join(f.root,"node_modules"),"dir");
    await f.write("package.json",JSON.stringify({...JSON.parse(f.pkg),scripts:{dev:"next dev"},dependencies:{next:"*",react:"*", "react-dom":"*"}}));
    await mkdir(join(f.root,router));
    if(router==="app")await f.write("app/layout.jsx","export default function Layout({children}){return <html><body>{children}</body></html>}");
    const file=router==="app"?"app/page.jsx":"pages/index.jsx";
    const original='export default function Home(){return <article style={{width:120}}>Current healthy generation</article>}';
    await f.write(file,original);
    const a=await studio(t,f.root);
    a.page.setDefaultTimeout(35000);
    await a.button("Review dev").waitFor();
    await a.runtime.agent("connect");
    await a.launch();
    const article=a.frame.locator("article");
    assert.equal(await article.textContent(),"Current healthy generation");
    const origin=new URL(await a.live.locator("iframe").getAttribute("src")).origin;
    const invalid="export default function Home(){return <";
    await f.write(file,invalid);
    // The request is immediate, not delayed for a watcher. A successful
    // response carrying the old route would be false verification evidence.
    let result;
    try { result=await fetch(origin,{signal:AbortSignal.timeout(20000)}); }
    catch(error){assert.ok(error instanceof Error);}
    if(result){
      assert.equal(result.ok,false,await result.text());
      assert.ok([500,503].includes(result.status));
    }
    await a.live.getByRole("status").filter({ hasText: /^Unavailable$/ }).waitFor();
    await assert.rejects(a.runtime.agent("get_selection"));
    assert.equal(await readFile(join(f.root,file),"utf8"),invalid);
    await a.click("Stop preview");
    await a.live.waitFor({state:"detached"});
    await assert.rejects(fetch(origin,{signal:AbortSignal.timeout(3000)}));
  });

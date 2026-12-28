import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { readFile } from "node:fs/promises";
import { fixture, studio } from "./live-support.mjs";

test(
  "real hybrid selection, conditional source review, preview restoration and no promotion",
  { timeout: 90000 },
  async (t) => {
    const f = await fixture(t);
    const code =
      'import React from "react";import {createRoot} from "react-dom/client";const small=location.pathname==="/compact";createRoot(document.getElementById("root")).render(<main><article style={{width:small?90:180,height:64,padding:8}}>Payments</article></main>)';
    await f.write("main.jsx", code);
    const app = await studio(t, f.root, { hybrid: true });
    const { page, live, runtime, frame } = app;
    await app.button("Review dev").waitFor();
    const capabilities = await runtime.agent("connect");
    assert.equal(capabilities.hybrid, "proposal-only-v1");
    await assert.rejects(runtime.agent("begin_change", {}), /READ_ONLY/);
    await app.launch();
    const button = (name) => live.getByRole("button", { name, exact: true });
    await button("Edit").click();
    const article = frame.locator("article");
    await article.click();
    await live.getByText("Hybrid draft", { exact: true }).click();
    const add = async (prop, value) => {
      await live.getByLabel("Draft property").selectOption(prop);
      await live.getByLabel("Draft value").fill(String(value));
      await button("Add to draft").click();
    };
    const run = async (name) => {
      const response = page.waitForResponse(
        (r) =>
          r.request().method() === "POST" &&
          r.request().postDataJSON()?.[0] === "hybrid",
      );
      await button(name).click();
      const result = await (await response).json();
      assert.ok(result.ok, JSON.stringify(result));
      return result.value;
    };
    await add("width", 205);
    await button("Keep suggestions in this tab").click();
    await add("width", 210);
    await button("Undo draft change").click();
    assert.equal((await runtime.agent("take_draft")).available, false);
    const first = await run("Check draft");
    assert.equal(first.intents[0].value, 205);
    assert.equal(first.phase, "prepared");
    const shown = article.evaluate(
      (el) =>
        new Promise((resolve) => {
          const timer = setInterval(() => {
            if (getComputedStyle(el).width === "205px") {
              clearInterval(timer);
              resolve(true);
            }
          }, 20);
          setTimeout(() => {
            clearInterval(timer);
            resolve(false);
          }, 6000);
        }),
    );
    assert.equal((await run("Sample width")).phase, "sampled");
    assert.ok(await shown);
    assert.equal(
      await article.evaluate((el) => getComputedStyle(el).width),
      "180px",
    );
    await button("Restore suggestions").click();
    await add("height", 72);
    const batch = await run("Check draft");
    assert.deepEqual(
      batch.intents.map((x) => x.route),
      ["proposal", "native"],
    );
    assert.equal((await run("Share draft with agent")).phase, "queued");
    const task = await runtime.agent("take_draft");
    assert.ok(task.available);
    assert.equal(task.file, "main.jsx");
    assert.equal(JSON.stringify(task).includes("Payments"), false);
    const reply = {
      request: task.request,
      version: task.version,
      edits: task.intents.map((i) => ({
        property: i.property,
        replacement: String(i.value),
        ...i.slots[0],
      })),
    };
    assert.equal(
      (await runtime.agent("propose_draft", reply)).status,
      "review-only",
    );
    await assert.rejects(runtime.agent("propose_draft", reply), /STALE_TARGET/);
    const review = await run("Refresh proposal");
    assert.equal(review.spans.length, 2);
    assert.equal(
      review.digest,
      undefined,
      "individual probes cannot certify combined layout",
    );
    assert.equal(await readFile(join(f.root, "main.jsx"), "utf8"), code);
    await run("Discard draft");
    assert.equal(await button("Restore suggestions").count(), 0);
    await live.getByLabel("Draft property").selectOption("height");
    await button("Protect current value").click();
    const protectedDraft = await run("Check draft");
    assert.equal(protectedDraft.intents[0].route, "protected");
    await live.getByText("Plan a separate change", { exact: true }).click();
    await run("Request plan");
    const plan = await runtime.agent("take_draft");
    assert.equal(plan.kind, "empty");
    assert.deepEqual(plan.protectedValues, [{ property: "height", value: 64 }]);
    await runtime.agent("suggest_plan", {
      request: plan.request,
      version: plan.version,
      kind: "empty",
      steps: ["Use a synthetic list."],
    });
    await run("Refresh proposal");
    await live.getByText("Use a synthetic list.", { exact: true }).waitFor();
    await run("Discard draft");
    assert.equal(await readFile(join(f.root, "main.jsx"), "utf8"), code);
    assert.deepEqual(app.errors, []);
  },
);

for (const commit of [false, true, "studio", "lost", "readback"])
  test(
    commit==="readback" ? "Public Hybrid Apply blocks writes after unavailable readback" :
    typeof commit==="string" ? "Public Hybrid Apply via "+commit+" retains history" : commit
      ? "M10 host-only reviewed Apply and offline undo/redo preserve protected height"
      : "M08 studio reviews a static active branch, validates it once without writing",
    { timeout: 90000 },
    async (t) => {
      const f = await fixture(t);
      const code =
        'import React from "react";import {createRoot} from "react-dom/client";const regular=true;createRoot(document.getElementById("root")).render(<main><article style={{width:regular?180:90,height:64}}>Order</article><aside>Control</aside></main>)';
      await f.write("main.jsx", code);
      const app = await studio(t, f.root, { hybrid: true, transactionCheckpoint(phase){
        if(commit==="readback"&&phase==="readback")throw Error("unreadable");
      } });
      const { page, live, runtime, frame } = app;
      await app.button("Review dev").waitFor();
      await runtime.agent("connect");
      await app.launch();
      const click = (name) =>
        live.getByRole("button", { name, exact: true }).click();
      await click("Edit");
      await frame.locator("article").click();
      await live.getByText("Hybrid draft", { exact: true }).click();
      let request;
      const run = async (name) => {
        const reply = page.waitForResponse(
          (r) =>
            r.request().method() === "POST" &&
            r.request().postDataJSON()?.[0] === "hybrid",
        );
        await click(name);
        const response = await reply;
        request = response.request();
        const result = await response.json();
        assert.ok(result.ok, JSON.stringify(result));
        return result.value;
      };
      await live.getByLabel("Draft property").selectOption("height");
      await click("Protect current value");
      await live.getByLabel("Draft property").selectOption("width");
      await live.getByLabel("Draft value").fill("204");
      await click("Add to draft");
      assert.equal((await run("Check draft")).phase, "prepared");
      await run("Share draft with agent");
      const task = await runtime.agent("take_draft");
      assert.deepEqual(task.protectedValues, [
        { property: "height", value: 64 },
      ]);
      const result = await runtime.agent("propose_draft", {
        request: task.request,
        version: task.version,
        edits: [
          {
            property: "width",
            ...task.intents[0].slots[0],
            replacement: "204",
          },
        ],
      });
      assert.deepEqual(result, { status: "review-only" });
      const proposal = await run("Refresh proposal");
      assert.equal(proposal.spans[0].expected, "180");
      assert.match(proposal.digest, /^[0-9a-f]{64}$/);
      const approved = await run("Validate reviewed diff");
      assert.equal(approved.phase, "validated");
      assert.ok(!("ticket" in approved));
      assert.equal(
        await frame
          .locator("article")
          .evaluate((el) => getComputedStyle(el).width),
        "180px",
      );
      assert.equal(await readFile(join(f.root, "main.jsx"), "utf8"), code);
      if (commit) {
        const session = request.postDataJSON()[1],
          headers = request.headers();
        const rpc = async (action, command = crypto.randomUUID()) =>
          page.evaluate(
            async ({ action, command, session, headers }) => {
              return (
                await fetch("/rpc", {
                  method: "POST",
                  headers: {
                    "Content-Type": "application/json",
                    "X-Quil-Version": headers["x-quil-version"],
                    Authorization: headers.authorization,
                  },
                  body: JSON.stringify([
                    "command",
                    session,
                    JSON.stringify(
                      action === "history" ? { action } : { action, command },
                    ),
                  ]),
                })
              ).json();
            },
            { action, command, session, headers },
          );
        const review = (query) => page.evaluate(
          ({ session, query }) => window.quilProjects.runtime.code(session, query),
          { session, query },
        );
        assert.deepEqual((await review("list")).value.files, []);
        assert.equal((await review("../main.jsx")).ok, false);
        assert.equal((await rpc("undo")).error.code, "BUSY");
        if(commit===true){
          const change=await runtime.persistReviewed(session,{draft:approved.draft,version:approved.version});
          assert.ok(change.receipt,JSON.stringify(change));
        } else {
          const apply=(data,version="0.12",key=headers.authorization)=>page.evaluate(async ({session,data,version,key})=>{
            const res=await fetch("/rpc",{method:"POST",headers:{"Content-Type":"application/json",
              "X-Quil-Version":version,Authorization:key},
              body:JSON.stringify(["hybrid_apply",session,JSON.stringify(data)])});
            return res.ok?res.json():res.status;
          },{session,data,version,key});
          const ref={draft:approved.draft,version:approved.version,digest:approved.digest,confirm:true,protocol:"reviewed-apply-v1"};
          for(const bad of [{...ref,path:"other.jsx"},{...ref,confirm:false},{...ref,digest:"f".repeat(64)},{...ref,version:crypto.randomUUID()}]){
            assert.equal((await apply(bad)).ok,false);
          }
          assert.equal(await apply(ref,"0.11"),400);
          assert.equal(await apply(ref,"0.12","Bearer invalid"),401);
          assert.equal(await readFile(join(f.root,"main.jsx"),"utf8"),code);
          let writes=0;
          const isApply=r=>r.method()==="POST"&&r.postDataJSON()?.[0]==="hybrid_apply";
          page.on("request",r=>{if(isApply(r))writes++});
          const completed=Promise.withResolvers();
          if(commit==="lost"){
            await page.route("**/rpc",async route=>{
              if(!isApply(route.request()))return route.continue();
              const response=await route.fetch();
              completed.resolve(await response.json());
              await route.abort();
            });
          }else page.waitForResponse(r=>isApply(r.request())).then(r=>r.json()).then(completed.resolve);
          await click("Apply reviewed change");
          const saved=await completed.promise;
          assert.ok(saved.ok,JSON.stringify(saved));
          assert.equal(saved.value.command,approved.draft);
          if(commit==="readback"){
            assert.equal(saved.value.state,"uncertain");
            assert.equal((await review("list")).ok, false);
            assert.equal(saved.value.error.code,"RECOVERY_REQUIRED");
            assert.deepEqual(saved.value.history,{undo:0,redo:0});
            await live.getByRole("button",{name:"Check width status"}).waitFor();
            assert.equal(writes,1);
            assert.equal((await rpc("status",ref.draft)).value.transaction,saved.value.transaction);
            assert.equal((await apply(ref)).value.transaction,saved.value.transaction);
            assert.equal(await readFile(join(f.root,"main.jsx"),"utf8"),code.replace("?180","?204"));
            return;
          }
          assert.equal(saved.value.receipt.intent,"edit");
          assert.deepEqual(saved.value.history,{undo:1,redo:0,undoProperty:"width"});
          await live.getByRole("button",{name:"Undo width adjustment",exact:true}).waitFor();
          assert.equal(writes,1);
          if(commit==="lost")await page.unroute("**/rpc");
          const repeat=await apply(ref);
          assert.equal(repeat.value.receipt.transaction,saved.value.receipt.transaction);
          assert.deepEqual(repeat.value.history,saved.value.history);
          assert.equal((await apply({...ref,digest:"f".repeat(64)})).error.code,"ID_REUSED");
        }
        await runtime.agent("disconnect");
        const read = () => readFile(join(f.root, "main.jsx"), "utf8");
        const edited = code.replace("?180", "?204");
        assert.equal(await read(), edited);
        const rendered = async (width) => {
          const node = frame.locator("article");
          for (let i = 0; i < 80; i++) {
            const size = await node.evaluate((el) => [
              el.offsetWidth,
              el.offsetHeight,
            ]);
            if (size[0] === width && size[1] === 64) return;
            await new Promise((r) => setTimeout(r, 100));
          }
          assert.fail("Expected width " + width + " and protected height 64");
        };
        await rendered(204);
        const { files } = (await review("list")).value;
        assert.equal(files.length, 1);
        assert.equal(files[0].history.length, 1);
        assert.equal(files[0].history[0].origin, "Hybrid");
        assert.equal(files[0].history[0].property, "width");
        assert.match((await review(files[0].id)).value.rows[0].next, /204/);
        for (const action of ["undo", "redo"]) {
          await live.getByText("Live", { exact: true }).waitFor();
          const edit = live.getByRole("button", { name: "Edit", exact: true });
          if (await edit.count()) await edit.click();
          await frame.locator("article").click();
          await live.getByLabel("Size property").waitFor();
          await page.mouse.move(1, 1);
          const id = crypto.randomUUID(),
            result = await rpc(action, id);
          assert.ok(result.value?.receipt, JSON.stringify(result));
          assert.equal(result.value.receipt.intent, action);
          const latest = (await review("list")).value.files[0];
          assert.equal(latest.changed, action === "redo");
          assert.equal(latest.history.at(-1).intent, action);
          assert.deepEqual(
            result.value.history,
            action === "undo"
              ? { undo: 0, redo: 1, redoProperty: "width" }
              : { undo: 1, redo: 0, undoProperty: "width" },
          );
          assert.equal(
            (await rpc(action, id)).value.receipt.transaction,
            result.value.receipt.transaction,
          );
          assert.equal(await read(), action === "undo" ? code : edited);
          await rendered(action === "undo" ? 180 : 204);
          console.log(
            "M10 browser",
            action,
            result.value.state,
            result.value.history,
          );
        }
      } else await run("Discard draft");
      assert.deepEqual(app.errors, []);
    },
  );

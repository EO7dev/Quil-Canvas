import { tmpdir } from "node:os";
import { registerOrbit } from "../scripts/orbit-states.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createInterface } from "node:readline";
import { join, resolve } from "node:path";
import { copyFile, mkdtemp, readFile, rm, symlink } from "node:fs/promises";
import { chromium } from "playwright-core";

test(
  "Studio · open the real practice app, retain a live overlay, write source, then undo",
  { timeout: 90000 },
  async (t) => {
    const root = await mkdtemp(resolve(".test-practice-"));
    let stop;
    t.after(async () => {
      try {
        await stop?.();
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });
    for (const f of [
      "index.html",
      "app.css",
      "main.jsx",
      "SplitBill.jsx",
      "split-bill.css",
      "flows.jsx",
      "fixtures.js",
      "scenes.json",
      "package.json",
    ])
      await copyFile("practice/" + f, join(root, f));
    await symlink(
      resolve("node_modules"),
      join(root, "node_modules"),
      process.platform === "win32" ? "junction" : "dir",
    );
    const home = await mkdtemp(join(tmpdir(), "quil-orbit-home-"));
    t.after(() => rm(home, { recursive: true, force: true }));
    await registerOrbit(root, join(home, ".quil", "scenarios"));
    const child = spawn(
      process.execPath,
      [resolve("dist/connect/runtime/cli.mjs"), "--no-open"],
      {
        cwd: root,
        env: { ...process.env, HOME: home, USERPROFILE: home },
        stdio: ["ignore", "pipe", "inherit"],
      },
    );
    const exit = once(child, "exit");
    stop = async () => {
      if (child.exitCode === null) child.kill();
      const [status] = await exit;
      assert.equal(status, 0, "Connector shutdown");
    };
    const lines = createInterface({ input: child.stdout });
    const url = await Promise.race([
      once(lines, "line").then(([url]) => url),
      exit.then(() => {
        throw Error("connector exited");
      }),
    ]);
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    });
    t.after(() => browser.close());
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(14000);
    const errors = [];
    const badRequests = [];
    page.on("response", response => {
      if (response.status() === 400 && response.url().endsWith("/rpc"))
        badRequests.push(response.request().postDataJSON()[0]);
    });
    page.on("pageerror", (e) => errors.push(e.message));
    const button = (name) => page.getByRole("button", { name, exact: true });
    const click = (name) => button(name).click();
    const shot = async (name) => {
      if (process.env.QUIL_CHECK_SHOTS) {
        await page.waitForTimeout(300);
        await page.screenshot({
          path: join(process.env.QUIL_CHECK_SHOTS, name + ".png"),
        });
      }
    };
    try {
      await page.goto(url);
      await button("Open project").waitFor();
      await shot("launch");
      for (const name of [
        "Open project",
        "Inspect npm",
        "Review dev",
        "Approve and start",
      ])
        await click(name);
      await page.getByText("Live", { exact: true }).waitFor();
      await shot("primary");
      await click("Globals");
      const globals=page.getByRole("dialog",{name:"Globals"});
      await globals.getByLabel("Category").selectOption("Colours");
      await globals.getByRole("button").filter({hasText:"#171925"}).first().waitFor();
      await globals.locator('[aria-busy="false"]').waitFor();
      await shot("globals");
      await globals.getByRole("button",{name:"Close",exact:true}).click();
      await globals.waitFor({state:"detached"});
      await click("Code");
      await page.getByText("No saved edits in this session.").waitFor();
      await page.keyboard.press("Escape");
      await button("Transaction drawer").waitFor();
      await click("Artboards");
      const boards = page.locator(".boards");
      await boards.getByLabel("Artboard state").selectOption("");
      await boards.locator(".board-pick").nth(2).waitFor();
      await shot("grid");
      if (process.env.QUIL_PROFILE) {
        await click("Pan (H)");
        await click("Zoom in");
        const pan = async (label) => {
          const sample = await boards.locator(".board-scroll").evaluate(async el => {
            const frames = [];
            const max = el.scrollWidth - el.clientWidth;
            if (max <= 0) throw Error("Nothing to pan");
            const start = performance.now();
            let last = start;
            for (let i=0; i<120; i++) {
              await new Promise(requestAnimationFrame);
              el.scrollLeft = max * (1 - Math.cos(i * Math.PI / 30)) / 2;
              const end = performance.now();
              frames.push(end - last);
              last = end;
            }
            el.scrollLeft = 0;
            return {fps:120000/(last-start),worstMs:Math.max(...frames)};
          });
          console.log(label, sample);
        };
        await pan("Default boards");
        await boards.getByLabel("Artboard state").selectOption("*");
        await boards.getByText("Shown").first().waitFor();
        await pan("With interactive states");
        await boards.getByLabel("Artboard state").selectOption("");
        await click("Zoom out");
        await click("Select (V)");
        await boards.locator(".board-pick").nth(1).waitFor();
        console.log("Cached board switching p95 ms", await boards.evaluate(async el => {
          const times = [];
          const picks = [...el.querySelectorAll(".board-pick")];
          for(let i=0;i<22;i++){
            const pick = picks[i%2];
            const start = performance.now();
            pick.click();
            do {
              await new Promise(requestAnimationFrame);
              if(performance.now()-start>3000) throw Error("Board switch timed out");
            } while(pick.disabled || !pick.closest('[data-editing="true"]') || !el.querySelector(".qselected"));
            times.push(performance.now()-start);
          }
          return times.slice(2).sort((a,b)=>a-b)[18];
        }));
        console.log("Same board selection p95 ms", await boards.evaluate(async el => {
          const times = [];
          const pick = el.querySelectorAll(".board-pick")[1];
          for(let i=0;i<20;i++){
            const start=performance.now();
            pick.click();
            do {
              await new Promise(requestAnimationFrame);
              if(performance.now()-start>3000) throw Error("Selection timed out");
            } while(pick.disabled || !el.querySelector(".qselected"));
            times.push(performance.now()-start);
          }
          return times.sort((a,b)=>a-b)[18];
        }));
        await click("Clear selection");
      }
      await click("Interact (I)");
      const frame = boards.locator(".board").first().frameLocator("iframe");
      await frame.locator(".transaction").first().click();
      await frame.locator("article").waitFor();
      await click("Focus Desktop");
      await page.waitForFunction(
        () => document.querySelectorAll(".board").length === 1,
      );
      await frame.locator("article").waitFor();
      await frame.getByLabel("Close", { exact: true }).click();
      await click("Select (V)");
      await boards.locator(".board-pick").waitFor();
      const card = frame.locator(".balance");
      const box = await card.boundingBox();
      if (process.env.QUIL_PROFILE) {
        const flow = await frame.locator('[data-quil-layer="Cash flow"]').boundingBox();
        console.log("Alternating element selection p95 ms", await boards.evaluate(async (el, targets) => {
          const pick = el.querySelector(".board-pick");
          const times = [];
          for (let i = 0; i < 20; i++) {
            const { x, y, height, label } = targets[i % 2];
            const start = performance.now();
            pick.dispatchEvent(new MouseEvent("click", {
              bubbles: true, detail: 1, clientX: x + 10, clientY: y + height * 0.52,
            }));
            do {
              await new Promise(requestAnimationFrame);
              if (performance.now() - start > 3000) throw Error("Expected selection " + label);
            } while (pick.disabled || el.querySelector(".qselected strong")?.textContent !== label ||
              !el.querySelector(".inspect-outline"));
            times.push(performance.now() - start);
          }
          return times.sort((a,b) => a-b)[18];
        }, [{ ...box, label: "Balance card" }, { ...flow, label: "Cash flow" }]));
      }
      await page.mouse.click(box.x + 10, box.y + box.height * 0.52);
      // A previous element can still own the inspector while the pick is in flight.
      await boards.locator(".qselected strong").filter({ hasText: /^Balance card$/ }).waitFor();
      await boards.getByLabel("Size property").selectOption("padding");
      await click("Layers");
      const layers = boards.locator(".qnavlist");
      await layers.getByText("Balance card", { exact: true }).waitFor();
      await layers.getByText("Overview panels", { exact: true }).waitFor();
      await shot("focused");
      await boards.getByRole("button", { name: "Agent", exact: true }).click();
      await click("Open hybrid draft for this element");
      await boards.locator("details.hybrid-draft[open]").waitFor();
      await boards.locator("details.hybrid-draft summary").first().click();
      await click("Adjust padding live");
      await boards
        .getByRole("region", { name: "Live padding adjustment" })
        .getByText("This instance", { exact: true })
        .click();
      const field = boards.getByLabel("Live padding in pixels");
      const source = () => readFile(join(root, "main.jsx"), "utf8");
      const before = await source();
      if (process.env.QUIL_PROFILE) {
        // Use browser time origins to compare the editor with its cross-origin
        // iframe. Also report full Playwright round trips independently.
        await field.evaluate(el => {
          window.previewInputs = [];
          el.addEventListener("input", () => {
            window.previewInputs.push([el.value, performance.timeOrigin + performance.now()]);
          }, true);
        });
        await card.evaluate(el => {
          const frames = window.previewFrames = [];
          let previous = getComputedStyle(el).paddingTop;
          function sample() {
            const value = getComputedStyle(el).paddingTop;
            if (value !== previous) frames.push([value, performance.timeOrigin + performance.now()]);
            previous = value;
            if (frames.length < 20) requestAnimationFrame(sample);
          }
          requestAnimationFrame(sample);
        });
        const latencies = [];
        for (let i=0; i<20; i++) {
          const value = 31 + i%6;
          const start = performance.now();
          await field.fill(String(value));
          await card.evaluate(async (el, value) => {
            const t = performance.now();
            while (getComputedStyle(el).paddingTop !== value+"px") {
              if (performance.now()-t > 3000) throw Error("Preview timed out");
              await new Promise(requestAnimationFrame);
            }
          },value);
          latencies.push(performance.now()-start);
        }
        const inputs = await page.evaluate(() => window.previewInputs);
        const frames = await card.evaluate(el => window.previewFrames);
        assert.equal(inputs.length, 20);
        assert.equal(frames.length, 20);
        const previews = inputs.map(([value, start], i) => {
          const [padding, end] = frames[i];
          assert.equal(padding, value + "px");
          assert.ok(end >= start);
          return end - start;
        });
        console.log("Input to computed padding at animation frame p95 ms", previews.sort((a,b)=>a-b)[18]);
        console.log("Playwright fill to computed padding p95 ms", latencies.sort((a,b)=>a-b)[18]);
      }
      await field.fill("38");
      await card.evaluate(
        (el) =>
          new Promise((resolve, reject) => {
            const until = Date.now() + 5000;
            function run() {
              if (getComputedStyle(el).paddingTop === "38px") resolve();
              else if (Date.now() > until) reject(Error("No live update"));
              else requestAnimationFrame(run);
            }
            run();
          }),
      );
      assert.equal(await source(), before);
      await shot("edit");
      await field.press("Enter");
      await button("Undo adjustment").waitFor();
      if(process.env.QUIL_RECOVERY) {
        const saved = await source();
        for (let i=0;i<Number(process.env.QUIL_RECOVERY);i++) {
          await click("Undo adjustment");
          await button("Redo adjustment").waitFor();
          assert.equal(await source(),before);
          await click("Redo adjustment");
          await button("Undo adjustment").waitFor();
          assert.equal(await source(),saved);
        }
      }
      assert.equal(
        await source(),
        before.replace(
          /padding:(\s*)30/,
          (_, space) => "padding:" + space + "38",
        ),
      );
      const code = boards.getByRole("button", { name: "Code", exact: true });
      const review = page.getByRole("dialog", { name: "Code review" });
      await code.click();
      await review
        .locator(".qcDel")
        .filter({ hasText: "30" })
        .first()
        .waitFor();
      await review
        .locator(".qcAdd")
        .filter({ hasText: "38" })
        .first()
        .waitFor();
      assert.match(
        await review.locator("article header").innerText(),
        /main.jsx/,
      );
      await review.getByText("Split", { exact: true }).click();
      await review.locator(".qcSplit").first().waitFor();
      await review.locator("aside:last-child button").last().click();
      await review.getByText("Selected edit").waitFor();
      // The heading changes immediately. Wait for the selected edit's own
      // patch before simulating an outage during the subsequent refresh.
      await review.locator(".qcAdd").filter({ hasText: "38" }).first().waitFor();
      await shot("code");
      // Interrupt only review reads. The running app and its real source must survive.
      const interrupt = (route) =>
        route.request().postDataJSON()[0] === "code"
          ? route.abort()
          : route.continue();
      await page.route("**/rpc", interrupt);
      await review.getByText(/Review unavailable/).waitFor();
      await review
        .locator(".qcAdd")
        .filter({ hasText: "38" })
        .first()
        .waitFor();
      await page.unroute("**/rpc", interrupt);
      await review.getByText(/Review unavailable/).waitFor({ state: "hidden" });
      await review.getByText("Return to canvas", { exact: false }).click();
      await review.waitFor({ state: "hidden" });
      // No pointer reselection after Vite reload and catalog refresh.
      await boards.locator(".board-pick:enabled").waitFor();
      await click("Undo adjustment");
      await button("Redo adjustment").waitFor();
      assert.equal(await source(), before);
      await code.click();
      await review.getByText("Restored to session baseline.").waitFor();
      await page.keyboard.press("Escape");
      await review.waitFor({ state: "hidden" });
      assert.deepEqual(errors, []);
      assert.deepEqual(badRequests, []);
    } catch (error) {
      await shot("trouble");
      console.log(errors);
      throw error;
    }
  },
);

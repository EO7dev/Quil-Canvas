import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import { startLocal } from "../runtime/local.mjs";
import { fixture } from "./live-support.mjs";

const frameCode = (
  await build({
    entryPoints: ["src/engine/runtime/frame.ts"],
    format: "iife",
    globalName: "CommandFrame",
    bundle: true,
    write: false,
  })
).outputFiles[0].text;
const source = `import React from "react";import {createRoot} from "react-dom/client";
import s from "./card.module.css";
createRoot(document.getElementById("root")).render(<main>
  <article className={s.card} style={{padding:8,color:"maroon","--keep":"original"}}>Card</article>
  <article>Sibling</article><input aria-label="Draft state" defaultValue="Original"/>
</main>);`;
const css =
  ".card {width:160px;min-height:32px} .card:hover {background-color:rgb(200,210,220)}";

async function setup(t) {
  const { root, write } = await fixture(t);
  await write("main.jsx", source);
  await write("card.module.css", css);
  const runtime = await startLocal(root);
  let browser;
  t.after(async () => {
    await browser?.close();
    await runtime.stop();
  });
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  });
  const page = await browser.newPage({ viewport: { width: 900, height: 650 } });
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(runtime.url);
  await page.waitForFunction(() => window.quilProjects?.runtime);
  await page.addScriptTag({ content: frameCode });
  await page.evaluate(async () => {
    const api = window.quilProjects;
    const candidate = (await api.choose()).value[0];
    await api.select(candidate.id, "npm");
    const review = (await api.runtime.review(candidate.id, "dev")).value;
    const server = (window.paddingServer = (
      await api.runtime.launch(candidate.id, review.grant)
    ).value);
    const frame = document.createElement("iframe");
    frame.title = "Command draft evidence";
    frame.style.cssText =
      "position:fixed;left:0;top:0;z-index:100;width:600px;height:400px;border:0";
    frame.src = server.origin;
    frame.onload = () => {
      window.paddingBridge = CommandFrame.connectFrame(
        server,
        frame.contentWindow,
        (value) => {
          window.paddingView = value;
        },
        (value) => {
          window.paddingSelection = value;
        },
      );
    };
    document.body.append(frame);
    setInterval(
      () => void window.paddingBridge?.inspection.configure([]),
      1000,
    );
  });
  await page.waitForFunction(
    () =>
      window.paddingView?.state === "live" &&
      window.paddingBridge?.inspection.commandPreviewAvailable,
  );
  const frame = page.frameLocator('iframe[title="Command draft evidence"]');
  const card = frame.getByText("Card", { exact: true });
  await frame.getByLabel("Draft state").fill("Keep application state");
  assert.equal(
    (
      await page.evaluate(() =>
        window.paddingBridge.inspection.mode(
          window.paddingServer.session,
          "edit",
        ),
      )
    ).ok,
    true,
  );
  await card.click();
  await page.mouse.move(750, 500);
  await page.waitForFunction(
    () =>
      window.paddingSelection?.observation?.tag === "article" &&
      !window.paddingSelection.observation.states.includes("hover"),
  );
  const instance = await page.evaluate(
    () => window.paddingSelection.observation.target.instance,
  );
  const inline = await card.getAttribute("style");
  const command = (payload) =>
    page.evaluate(
      (payload) => window.paddingBridge.inspection.commandPreview(payload),
      payload,
    );
  const padding = () =>
    card.evaluate((node) => getComputedStyle(node).paddingTop);
  const sheets = () => card.evaluate(() => document.adoptedStyleSheets.length);
  const render = (proof, value) =>
    page.evaluate(
      ({ proof, value }) =>
        window.paddingBridge.inspection.verifyRender({
          ...proof.target,
          external: proof.external,
          tag: proof.tag,
          context: { kind: "base" },
          property: "padding",
          value,
        }),
      { proof, value },
    );
  const unchanged = async () => {
    assert.equal(await readFile(join(root, "main.jsx"), "utf8"), source);
    assert.equal(await readFile(join(root, "card.module.css"), "utf8"), css);
    assert.equal(
      await frame.getByLabel("Draft state").inputValue(),
      "Keep application state",
    );
    assert.deepEqual(errors, []);
  };
  return {
    page,
    frame,
    card,
    instance,
    inline,
    command,
    padding,
    sheets,
    render,
    unchanged,
  };
}

test(
  "150 absolute padding updates restore exact inline state before final source proof",
  { timeout: 90000 },
  async (t) => {
    const f = await setup(t),
      command = randomUUID();
    const begun = await f.command({
      action: "begin",
      command,
      instance: f.instance,
    });
    assert.equal(begun.ok, true, JSON.stringify(begun));
    assert.equal(begun.value.value, 8);
    const last = await f.page.evaluate(async (command) => {
      for (let sequence = 1; sequence <= 150; sequence++) {
        const value = 8 + (sequence % 40);
        const result = await window.paddingBridge.inspection.commandPreview({
          action: "update",
          command,
          sequence,
          value,
        });
        if (
          !result.ok ||
          result.value.sequence !== sequence ||
          result.value.value !== value
        )
          throw Error(
            "Draft update failed: " + JSON.stringify({ sequence, result }),
          );
      }
      return 38;
    }, command);
    assert.equal(await f.padding(), last + "px");
    assert.equal(await f.sheets(), 1);
    assert.equal(await f.card.getAttribute("style"), f.inline);
    assert.equal((await f.render(begun.value.proof, last)).error.code, "BUSY");
    assert.equal(
      (
        await f.command({
          action: "update",
          command,
          sequence: 150,
          value: last,
        })
      ).ok,
      true,
    );
    assert.equal(
      (
        await f.command({
          action: "update",
          command,
          sequence: 150,
          value: last + 1,
        })
      ).error.code,
      "STALE_TARGET",
    );
    assert.equal(
      (await f.command({ action: "update", command, sequence: 149, value: 37 }))
        .error.code,
      "STALE_TARGET",
    );
    assert.equal(await f.padding(), last + "px");
    const finished = await f.command({
      action: "finish",
      command,
      sequence: 150,
    });
    assert.equal(finished.ok, true, JSON.stringify(finished));
    assert.equal(finished.value.value, last);
    assert.equal(finished.value.proof.current, "8px");
    assert.equal(await f.padding(), "8px");
    assert.equal(await f.sheets(), 0);
    assert.equal(await f.card.getAttribute("style"), f.inline);
    assert.equal(
      (await f.render(finished.value.proof, last)).value,
      "different",
    );
    assert.equal((await f.render(finished.value.proof, 8)).value, "matched");
    const proof = await f.page.evaluate(
      (instance) => window.paddingBridge.inspection.visual(instance, "padding"),
      f.instance,
    );
    assert.deepEqual(proof.value, finished.value.proof);
    assert.equal(
      (await f.command({ action: "update", command, sequence: 151, value: 40 }))
        .error.code,
      "STALE_TARGET",
    );
    assert.equal(
      (await f.command({ action: "finish", command, sequence: 150 })).error
        .code,
      "STALE_TARGET",
    );
    assert.equal((await f.command({ action: "cancel", command })).ok, true);
    const legacy = randomUUID();
    const applied = await f.page.evaluate(
      (command) =>
        window.paddingBridge.preview({
          command,
          sequence: 1,
          target: window.paddingSelection.observation.target,
          change: { property: "padding", px: 24 },
          sourcePreview: "",
        }),
      legacy,
    );
    assert.equal(applied.ok, true, JSON.stringify(applied));
    assert.equal(await f.padding(), "24px");
    assert.equal((await f.render(finished.value.proof, 24)).error.code, "BUSY");
    assert.equal(
      (
        await f.page.evaluate(
          (command) => window.paddingBridge.clearPreview(command),
          legacy,
        )
      ).ok,
      true,
    );
    assert.equal((await f.render(finished.value.proof, 24)).value, "different");
    assert.equal((await f.render(finished.value.proof, 8)).value, "matched");
    assert.equal(await f.card.getAttribute("style"), f.inline);
    await f.unchanged();
  },
);

test(
  "cancel, malformed updates, untouched finish and retired commands never leave a draft",
  { timeout: 90000 },
  async (t) => {
    const f = await setup(t),
      command = randomUUID();
    const begun = await f.command({
      action: "begin",
      command,
      instance: f.instance,
    });
    assert.equal(begun.ok, true, JSON.stringify(begun));
    assert.equal(
      (await f.command({ action: "update", command, sequence: 1, value: 24 }))
        .ok,
      true,
    );
    for (const payload of [
      { action: "update", command, sequence: 2, value: 24.5 },
      { action: "update", command, sequence: 2, value: -1 },
      { action: "update", command, sequence: 2, value: 28, property: "width" },
    ])
      assert.equal((await f.command(payload)).error.code, "INVALID_INPUT");
    assert.equal(
      (await f.command({ action: "finish", command, sequence: 0 })).error.code,
      "STALE_TARGET",
    );
    assert.equal(await f.padding(), "24px");
    assert.equal((await f.command({ action: "cancel", command })).ok, true);
    assert.equal((await f.command({ action: "cancel", command })).ok, true);
    assert.equal(await f.padding(), "8px");
    assert.equal(await f.sheets(), 0);
    assert.equal(await f.card.getAttribute("style"), f.inline);
    assert.equal(
      (await f.command({ action: "begin", command, instance: f.instance }))
        .error.code,
      "STALE_TARGET",
    );
    const delayed = randomUUID();
    assert.equal(
      (await f.command({ action: "cancel", command: delayed })).ok,
      true,
    );
    assert.equal(
      (
        await f.command({
          action: "begin",
          command: delayed,
          instance: f.instance,
        })
      ).error.code,
      "STALE_TARGET",
    );
    const untouched = randomUUID();
    assert.equal(
      (
        await f.command({
          action: "begin",
          command: untouched,
          instance: f.instance,
        })
      ).ok,
      true,
    );
    const finished = await f.command({
      action: "finish",
      command: untouched,
      sequence: 0,
    });
    assert.equal(finished.ok, true, JSON.stringify(finished));
    assert.equal(finished.value.value, 8);
    assert.equal(await f.sheets(), 0);
    await f.unchanged();
  },
);

test(
  "base padding refuses an active CSS state pin without clearing it",
  { timeout: 90000 },
  async (t) => {
    const f = await setup(t);
    const pin = await f.page.evaluate(
      (instance) =>
        window.paddingBridge.inspection.interaction(instance, "hover"),
      f.instance,
    );
    assert.equal(pin.ok, true, JSON.stringify(pin));
    const marker = await f.card.getAttribute("data-quil-interaction-preview");
    assert.ok(marker);
    const result = await f.command({
      action: "begin",
      command: randomUUID(),
      instance: f.instance,
    });
    assert.equal(result.error.code, "UNSUPPORTED");
    assert.equal(
      await f.card.getAttribute("data-quil-interaction-preview"),
      marker,
    );
    assert.equal(
      await f.card.evaluate((node) => getComputedStyle(node).backgroundColor),
      "rgb(200, 210, 220)",
    );
    assert.equal(await f.card.getAttribute("style"), f.inline);
    assert.equal(await f.sheets(), 0);
    await f.unchanged();
  },
);

test(
  "external DOM, stylesheet, viewport and selection changes cancel without overwriting them",
  { timeout: 90000 },
  async (t) => {
    const f = await setup(t);
    const begin = async () => {
      const command = randomUUID();
      const result = await f.command({
        action: "begin",
        command,
        instance: f.instance,
      });
      assert.equal(result.ok, true, JSON.stringify(result));
      assert.equal(
        (await f.command({ action: "update", command, sequence: 1, value: 24 }))
          .ok,
        true,
      );
      return command;
    };
    const rejected = async (command) => {
      const result = await f.command({
        action: "finish",
        command,
        sequence: 1,
      });
      assert.equal(result.ok, false);
      assert.ok(
        ["STALE_TARGET", "STALE_REVISION"].includes(result.error.code),
        JSON.stringify(result),
      );
      assert.equal((await f.command({ action: "cancel", command })).ok, true);
      assert.equal(await f.padding(), "8px");
    };
    const inline = await begin();
    await f.card.evaluate((node) => {
      node.style.color = "green";
    });
    await rejected(inline);
    assert.equal(await f.card.evaluate((node) => node.style.color), "green");
    assert.equal(await f.sheets(), 0);

    const stylesheet = await begin();
    await f.card.evaluate(() => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync("body { background-color: rgb(240, 220, 180); }");
      window.externalDraftSheet = sheet;
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    });
    await rejected(stylesheet);
    assert.equal(
      await f.card.evaluate(
        () =>
          document.adoptedStyleSheets.length === 1 &&
          document.adoptedStyleSheets[0] === window.externalDraftSheet,
      ),
      true,
    );
    await f.card.evaluate(() => {
      document.adoptedStyleSheets = [];
    });

    const viewport = await begin();
    await f.page
      .locator('iframe[title="Command draft evidence"]')
      .evaluate((node) => {
        node.style.width = "500px";
      });
    await f.card.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const deadline = performance.now() + 3000;
          function resized() {
            if (innerWidth === 500) resolve(true);
            else if (performance.now() > deadline)
              reject(Error("Viewport did not resize"));
            else requestAnimationFrame(resized);
          }
          resized();
        }),
    );
    await rejected(viewport);
    const selection = await begin();
    await f.page.evaluate(() => window.paddingBridge.inspection.select(null));
    await rejected(selection);
    assert.equal(await f.sheets(), 0);
    assert.equal(await f.card.evaluate((node) => node.style.color), "green");
    await f.unchanged();
  },
);

test(
  "real pointer entry invalidates a frozen no-hover padding draft without changing source",
  { timeout: 90000 },
  async (t) => {
    const f = await setup(t),
      command = randomUUID();
    assert.equal(
      await f.card.evaluate((node) => node.matches(":scope:hover")),
      false,
    );
    const begun = await f.command({
      action: "begin",
      command,
      instance: f.instance,
    });
    assert.equal(begun.ok, true, JSON.stringify(begun));
    assert.equal(begun.value.proof.activeStates.includes("hover"), false);
    assert.equal(
      (await f.command({ action: "update", command, sequence: 1, value: 24 }))
        .ok,
      true,
    );
    assert.equal(await f.padding(), "24px");
    await f.card.hover({ position: { x: 2, y: 2 } });
    assert.equal(
      await f.card.evaluate((node) => node.matches(":scope:hover")),
      true,
    );
    const update = await f.command({
      action: "update",
      command,
      sequence: 2,
      value: 28,
    });
    assert.equal(update.ok, false);
    assert.equal(update.error.code, "STALE_TARGET");
    const finish = await f.command({ action: "finish", command, sequence: 1 });
    assert.equal(finish.ok, false);
    assert.equal(finish.error.code, "STALE_TARGET");
    assert.equal((await f.command({ action: "cancel", command })).ok, true);
    assert.equal(await f.padding(), "8px");
    assert.equal(await f.sheets(), 0);
    assert.equal(await f.card.getAttribute("style"), f.inline);
    assert.equal(
      await f.card.evaluate((node) => node.matches(":scope:hover")),
      true,
    );
    await f.unchanged();
  },
);

test(
  "unconfirmed restoration blocks editing and explicit cancel can recover only the owned sheet",
  { timeout: 90000 },
  async (t) => {
    const f = await setup(t),
      command = randomUUID();
    const begun = await f.command({
      action: "begin",
      command,
      instance: f.instance,
    });
    assert.equal(begun.ok, true, JSON.stringify(begun));
    assert.equal(
      (await f.command({ action: "update", command, sequence: 1, value: 24 }))
        .ok,
      true,
    );
    await f.card.evaluate(() => {
      let owner = document,
        descriptor;
      while (
        owner &&
        !(descriptor = Object.getOwnPropertyDescriptor(
          owner,
          "adoptedStyleSheets",
        ))
      )
        owner = Object.getPrototypeOf(owner);
      if (!descriptor?.get || !descriptor.set)
        throw Error("Missing stylesheet accessor");
      Object.defineProperty(document, "adoptedStyleSheets", {
        configurable: true,
        get() {
          return descriptor.get.call(document);
        },
        set() {
          throw Error("Simulated restoration failure");
        },
      });
    });
    const failed = await f.command({ action: "cancel", command });
    assert.equal(failed.error.code, "RESET_FAILED");
    assert.equal(await f.padding(), "24px");
    const denied = await f.page.evaluate(
      (instance) => window.paddingBridge.inspection.visual(instance, "padding"),
      f.instance,
    );
    assert.equal(denied.error.code, "RESET_FAILED");
    assert.equal(
      (await f.render(begun.value.proof, 24)).error.code,
      "RESET_FAILED",
    );
    await f.card.evaluate(() => {
      delete document.adoptedStyleSheets;
    });
    assert.equal((await f.command({ action: "cancel", command })).ok, true);
    assert.equal(await f.padding(), "8px");
    assert.equal(await f.sheets(), 0);
    assert.equal(await f.card.getAttribute("style"), f.inline);
    assert.equal(
      (
        await f.command({
          action: "begin",
          command: randomUUID(),
          instance: f.instance,
        })
      ).error.code,
      "RESET_FAILED",
    );
    await f.unchanged();
  },
);

test(
  "history lookup restores only an absent exact source target and preserves an active state pin",
  { timeout: 90000 },
  async (t) => {
    const f = await setup(t);
    const captured = await f.page.evaluate(
      (instance) => window.paddingBridge.inspection.visual(instance, "padding"),
      f.instance,
    );
    assert.equal(captured.ok, true, JSON.stringify(captured));
    const proof = captured.value;
    const history = {
      command: randomUUID(),
      target: proof.target,
      parent: proof.parent,
      index: proof.index,
      siblings: proof.siblings,
      parentCount: proof.parentCount,
      count: proof.count,
      tag: proof.tag,
      external: proof.external,
      value: 8,
    };
    const restore = (item) =>
      f.page.evaluate(
        (item) => window.paddingBridge.inspection.restoreHistory(item),
        item,
      );
    assert.equal(
      await f.page.evaluate(
        () => window.paddingBridge.inspection.commandHistoryTargetAvailable,
      ),
      true,
    );
    assert.equal((await restore(history)).error.code, "STALE_TARGET");
    assert.equal(
      (
        await f.page.evaluate(() =>
          window.paddingBridge.inspection.select(null),
        )
      ).ok,
      true,
    );
    const wrong = await restore({
      ...history,
      target: { ...history.target, revision: "0".repeat(64) },
    });
    assert.equal(wrong.error.code, "STALE_REVISION");
    assert.equal(
      (await f.page.evaluate(() => window.paddingBridge.inspection.selected()))
        .value,
      null,
    );
    assert.equal(
      (await restore({ ...history, count: history.count + 1 })).error.code,
      "STALE_TARGET",
    );
    const recovered = await restore(history);
    assert.equal(recovered.ok, true, JSON.stringify(recovered));
    assert.deepEqual(recovered.value.target, history.target);
    assert.deepEqual(recovered.value.parent, history.parent);
    assert.equal(recovered.value.current, "8px");
    assert.ok(recovered.value.epoch > proof.epoch);
    const fresh = await f.page.evaluate(
      (instance) => window.paddingBridge.inspection.visual(instance, "padding"),
      recovered.value.instance,
    );
    assert.deepEqual(fresh.value, recovered.value);
    const pin = await f.page.evaluate(
      (instance) =>
        window.paddingBridge.inspection.interaction(instance, "hover"),
      recovered.value.instance,
    );
    assert.equal(pin.ok, true, JSON.stringify(pin));
    const marker = await f.card.getAttribute("data-quil-interaction-preview");
    assert.ok(marker);
    assert.equal((await restore(history)).error.code, "UNSUPPORTED");
    assert.equal(
      await f.card.getAttribute("data-quil-interaction-preview"),
      marker,
    );
    assert.equal(await f.padding(), "8px");
    assert.equal(await f.card.getAttribute("style"), f.inline);
    await f.unchanged();
  },
);

test(
  "history lookup refuses newer direct deselection before the parent receives its packet",
  { timeout: 90000 },
  async (t) => {
    const f = await setup(t);
    const captured = await f.page.evaluate(
      (instance) => window.paddingBridge.inspection.visual(instance, "padding"),
      f.instance,
    );
    assert.equal(captured.ok, true, JSON.stringify(captured));
    const proof = captured.value;
    const history = {
      command: randomUUID(),
      target: proof.target,
      parent: proof.parent,
      index: proof.index,
      siblings: proof.siblings,
      parentCount: proof.parentCount,
      count: proof.count,
      tag: proof.tag,
      external: proof.external,
      value: 8,
    };
    assert.equal(
      (
        await f.page.evaluate(() =>
          window.paddingBridge.inspection.select(null),
        )
      ).ok,
      true,
    );
    // Delay only guest observations. The real click still reaches the guest,
    // and the real private request and refusal continue through MessagePort.
    await f.card.evaluate(() => {
      const send = MessagePort.prototype.postMessage;
      const held = [];
      MessagePort.prototype.postMessage = function (message, ...args) {
        if (message?.kind === "selection") held.push([this, message, args]);
        else send.call(this, message, ...args);
      };
      window.releaseCommandSelections = () => {
        MessagePort.prototype.postMessage = send;
        for (const [port, message, args] of held)
          send.call(port, message, ...args);
        return held.map(([, message]) => ({
          intent: message.intent,
          mode: message.mode,
          selected: message.observation?.target.instance ?? null,
        }));
      };
    });
    await f.page.mouse.click(580, 380);
    const refused = await f.page.evaluate(
      (item) => window.paddingBridge.inspection.restoreHistory(item),
      history,
    );
    assert.equal(refused.error.code, "STALE_TARGET");
    assert.equal(
      (await f.page.evaluate(() => window.paddingBridge.inspection.selected()))
        .value,
      null,
    );
    const delayed = await f.card.evaluate(() =>
      window.releaseCommandSelections(),
    );
    assert.ok(delayed.length > 0);
    assert.ok(delayed.every((packet) => Number.isSafeInteger(packet.intent)));
    assert.equal(delayed.at(-1).mode, "edit");
    assert.equal(delayed.at(-1).selected, null);
    // This reply follows the released observations on the same port.
    await f.page.evaluate(() => window.paddingBridge.inspection.selected());
    const recovered = await f.page.evaluate(
      (item) => window.paddingBridge.inspection.restoreHistory(item),
      history,
    );
    assert.equal(recovered.ok, true, JSON.stringify(recovered));
    assert.deepEqual(recovered.value.target, history.target);
    assert.equal(await f.padding(), "8px");
    assert.equal(await f.card.getAttribute("style"), f.inline);
    await f.unchanged();
  },
);

test(
  "disposing the frame clears its managed overlay without resetting application state",
  { timeout: 90000 },
  async (t) => {
    const f = await setup(t),
      command = randomUUID();
    assert.equal(
      (await f.command({ action: "begin", command, instance: f.instance })).ok,
      true,
    );
    assert.equal(
      (await f.command({ action: "update", command, sequence: 1, value: 24 }))
        .ok,
      true,
    );
    await f.page.evaluate(() => window.paddingBridge.dispose());
    await f.card.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const deadline = performance.now() + 8000;
          function sample() {
            if (!document.adoptedStyleSheets.length) resolve(true);
            else if (performance.now() > deadline)
              reject(Error("Managed overlay outlived the frame lease"));
            else requestAnimationFrame(sample);
          }
          sample();
        }),
    );
    assert.equal(await f.padding(), "8px");
    assert.equal(await f.card.getAttribute("style"), f.inline);
    assert.equal(
      (await f.command({ action: "update", command, sequence: 2, value: 40 }))
        .error.code,
      "STALE_TARGET",
    );
    await f.unchanged();
  },
);

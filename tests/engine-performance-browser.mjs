import test from "node:test";
import assert from "node:assert/strict";
import { openPreview } from "./preview.mjs";
import { openProbe } from "../src/engine/inspection/browser.ts";
async function probe(t) {
  const page = await openPreview(t);
  await page.route("http://localhost/**", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: '<meta name="quil-session" content="ok"><style data-vite-dev-id="x">button{width:100px}button{height:40px}</style><body><button data-quil-site="button">Pick</button><section></section></body>',
    }),
  );
  await page.goto("http://localhost/");
  const options = {
    origin: "http://localhost",
    nonce: "ok",
    styles: [
      {
        file: "a.css",
        viteId: "x",
        text: "button{width:100px}button{height:40px}",
      },
    ],
  };
  return { page, options };
}
test("P07/P08 remounts, same-turn reparenting, shadow DOM, duplicate selectors and live CSSOM", async (t) => {
  const { page, options } = await probe(t);
  const handle = await page.evaluateHandle(openProbe, options);
  const checks = await handle.evaluate(async (fn) => {
    const button = document.querySelector("button"),
      section = document.querySelector("section");
    const original = document.querySelectorAll.bind(document);
    let queries = 0;
    document.querySelectorAll = function (s) {
      if (s === "button") queries++;
      return original(s);
    };
    const hit = fn({ point: { x: 14, y: 14 } });
    const once = queries === 1;
    const id = hit.instance;
    const sample = () => fn({ instance: id });
    const before = hit.parents[id];
    hit.parents[id] = "mutated";
    const isolated = sample().parents[id] === before;
    section.append(button);
    button.setAttribute("data-quil-call", "changed");
    const moved = sample();
    button.style.width = "120px";
    const inline = sample();
    document.styleSheets[0].cssRules[0].style.width = "300px";
    const css = sample();
    await Promise.resolve();
    section.before(button);
    await Promise.resolve();
    const back = sample();
    const clone = button.cloneNode(true);
    button.replaceWith(clone);
    const retired = sample() === null && fn.locate(id) === undefined;
    const other = fn({ point: { x: 14, y: 14 } });
    clone.replaceWith(button);
    const restored = fn.locate(id) === button;
    section.attachShadow({ mode: "open" }).append(button);
    return [
      once,
      isolated,
      moved.parents[id] !== before,
      moved.calls[id] === "changed",
      inline.overrides[id].includes("width"),
      css.blocked === "AMBIGUOUS_SOURCE",
      back.parents[id] === before,
      retired,
      other.instance !== id,
      restored,
      !fn.locate(id),
    ];
  });
  assert.deepEqual(checks, Array(checks.length).fill(true));
});
test("P08 live guest checks actual CSSOM, changed text and recycled key despite a warm mirror", async (t) => {
  const { page, options } = await probe(t);
  const handle = await page.evaluateHandle(() => ({
    node: document.querySelector("button"),
    mirrors: new Map(),
    textOnly: false,
    identify: (el) => el.dataset.key ?? el.localName,
  }));
  const first = await page.evaluateHandle(openProbe, {
    ...options,
    live: handle,
  });
  assert.equal(
    await first.evaluate((fn) => fn({ instance: "button" }).blocked),
    null,
  );
  const second = await page.evaluateHandle(openProbe, {
    ...options,
    live: handle,
  });
  await page.evaluate(() => document.styleSheets[0].deleteRule(1));
  assert.equal(
    await second.evaluate((fn) => fn({ instance: "button" }).blocked),
    "AMBIGUOUS_SOURCE",
  );
  options.styles[0].text = "button{width:100px}";
  const refreshed = await page.evaluateHandle(openProbe, {
    ...options,
    live: handle,
  });
  assert.equal(
    await refreshed.evaluate((fn) => fn({ instance: "button" }).blocked),
    null,
  );
  await page.evaluate(
    () => (document.querySelector("button").dataset.key = "new"),
  );
  assert.equal(
    await refreshed.evaluate((fn) => fn({ instance: "button" })),
    null,
  );
});

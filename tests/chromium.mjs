import { app, BrowserWindow } from "electron";
import assert from "node:assert/strict";
import { resolve, join } from "node:path";
import { mkdtemp, cp, rm, readFile } from "node:fs/promises";
import { createServer } from "vite";
import { createMapper } from "../src/engine/mapping/index.ts";

function ok(result) {
  assert.equal(result.ok, true, JSON.stringify(result.error));
  return result.value;
}
function fault(result, code) {
  assert.equal(result.ok, false);
  assert.equal(result.error.code, code, JSON.stringify(result.error));
  assert.ok(result.error.nextAction);
}
async function run() {
  const dir = await mkdtemp(resolve(".test-chromium-"));
  const root = join(dir, "app");
  await cp("tests/fixtures/chromium", root, { recursive: true });
  const files = ["app.jsx", "styles.css", "index.html"];
  const bytes = () =>
    Promise.all(files.map((file) => readFile(join(root, file), "utf8")));
  const original = await bytes();
  const css = original[1];
  const mapper = ok(await createMapper(root, files.slice(0, 2)));
  let server, win;
  try {
    server = await createServer({
      root,
      configFile: false,
      plugins: [mapper.plugin],
      cacheDir: join(dir, "cache"),
      server: { host: "127.0.0.1", port: 0, hmr: false },
      optimizeDeps: {
        noDiscovery: true,
        include: [
          "react",
          "react-dom/client",
          "react/jsx-runtime",
          "react/jsx-dev-runtime",
        ],
      },
    });
    await server.listen();
    const origin = new URL(server.resolvedUrls.local[0]).origin;
    win = new BrowserWindow({
      show: false,
      width: 900,
      height: 900,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        backgroundThrottling: false,
      },
    });
    const wc = win.webContents;
    const js = (code) => wc.executeJavaScript(code);
    const load = async () => {
      await wc.loadURL(origin);
      await js(
        'new Promise((resolve,reject)=>{let n=0;const check=()=>document.querySelector("#card")?resolve():++n>100?reject(Error("missing card")):setTimeout(check,20);check()})',
      );
    };
    await load();
    const errors = [];
    wc.on("console-message", (event) => {
      if (event.level === "error") errors.push(event.message);
    });
    const listeners = () => [
      wc.debugger.listenerCount("message"),
      wc.debugger.listenerCount("detach"),
      wc.listenerCount("destroyed"),
      wc.listenerCount("did-start-navigation"),
    ];
    const initial = listeners();
    fault(
      await mapper.attachElectron(wc, "http://localhost:1"),
      "TRUST_REQUIRED",
    );
    wc.debugger.attach();
    fault(await mapper.attachElectron(wc, origin), "BUSY");
    assert.ok(wc.debugger.isAttached());
    wc.debugger.detach();
    const wrong = ok(await createMapper(root, files.slice(0, 2)));
    fault(await wrong.attachElectron(wc, origin), "BRIDGE_UNAVAILABLE");
    wrong.close();
    assert.deepEqual(listeners(), initial);
    let session = ok(await mapper.attachElectron(wc, origin));
    async function pick(selector) {
      const pt = await js(
        "(()=>{const r=document.querySelector(" +
          JSON.stringify(selector) +
          ").getBoundingClientRect();return {x:r.x+5,y:r.y+5}})()",
      );
      const selected = ok(await session.select(pt));
      assert.ok(selected, selector);
      return selected;
    }
    const setWidth = (width) =>
      wc.debugger.sendCommand("Emulation.setDeviceMetricsOverride", {
        width,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
      });
    const bind = (selection, property = "width") =>
      session.mapping.resolve(selection.observation, property, "instance");
    async function verify(selector, literal, index) {
      const selected = await pick(selector);
      const binding = ok(await bind(selected));
      assert.equal(binding.owner.file, "styles.css");
      assert.equal(css.slice(binding.span.start, binding.span.end), literal);
      assert.equal(binding.span.start, index);
      assert.equal(selected.chromium.computed.width, literal);
      return selected;
    }
    const resize = async (width) => {
      await setWidth(width);
      await js("new Promise(r=>setTimeout(r,60))");
    };
    await resize(600);
    const narrow = await verify("#card", "256px", css.indexOf("256px"));
    assert.equal(
      narrow.chromium.matched.rules.filter((r) => r.layers.length).length,
      1,
    );
    await verify("#equal", "302px", css.indexOf("302px"));
    const before = await pick("#card");
    await resize(900);
    fault(await bind(before), "STALE_TARGET");
    const wide = await verify("#card", "320px", css.indexOf("320px"));
    assert.equal(wide.chromium.backendNodeId, narrow.chromium.backendNodeId);
    const layered = wide.chromium.matched.rules.filter((r) => r.layers.length);
    assert.deepEqual(layered.map((r) => r.layers[0]).sort(), [
      "base",
      "utilities",
    ]);
    const active = layered.find((r) => r.layers[0] === "utilities");
    assert.deepEqual(active.conditions, ["(min-width: 768px)"]);
    assert.equal(wide.chromium.files[active.sheet], "styles.css");
    assert.equal(active.properties[0].range.startLine, 7);
    await verify("#equal", "302px", css.lastIndexOf("302px"));
    await verify("#important", "180px", css.indexOf("180px"));
    const box = await verify("#box", "225px", css.indexOf("225px"));
    assert.equal(box.observation.bounds.width, 227);
    fault(await bind(await pick("#width")), "AMBIGUOUS_SOURCE");
    const inherited = await pick("button");
    assert.ok(inherited.chromium.inherited.length);
    const review = ok(
      await session.reviewShared(inherited.observation, "width"),
    );
    assert.equal(review.affected.length, 2);
    ok(await session.confirmShared(review.id));
    assert.equal(
      ok(
        await session.mapping.resolve(inherited.observation, "width", "shared"),
      ).span.start,
      css.indexOf("400px"),
    );
    const repeated = await pick("section");
    assert.equal(repeated.scopeEvidence.readOnly, true);
    assert.equal(repeated.scopeEvidence.mountedAtSite, 2);
    for (const scope of ["instance", "page", "global"])
      assert.ok(repeated.scopeEvidence[scope]);
    assert.equal(
      ok(await session.reviewShared(repeated.observation, "width")).affected
        .length,
      2,
    );
    fault(await bind(repeated), "SCOPE_REQUIRED");
    const target = await pick("#card");
    await js('document.querySelector("#card").style.width="320px"');
    fault(await bind(target), "STALE_TARGET");
    const inline = await pick("#card");
    assert.ok(inline.chromium.matched.inline.some((p) => p.name === "width"));
    fault(await bind(inline), "AMBIGUOUS_SOURCE");
    await js('document.querySelector("#card").removeAttribute("style")');
    const originalNode = await pick("#card");
    await js(
      'document.querySelector("#card").replaceWith(document.querySelector("#card").cloneNode(true))',
    );
    fault(await bind(originalNode), "STALE_TARGET");
    const replacement = await pick("#card");
    assert.notEqual(
      originalNode.chromium.backendNodeId,
      replacement.chromium.backendNodeId,
    );
    await js(
      '(()=>{const s=document.createElement("style");s.id="injected";s.textContent="#card {width: 320px}";document.head.append(s)})()',
    );
    fault(await bind(replacement), "STALE_TARGET");
    const conflict = await pick("#card");
    fault(await bind(conflict), "UNSUPPORTED");
    assert.equal(
      ok(await bind(conflict, "height")).span.start,
      css.lastIndexOf("40px"),
    );
    assert.equal(ok(await bind(conflict, "text")).owner.file, "app.jsx");
    await js(
      'document.querySelector("#injected").textContent=".other { color:red }"',
    );
    fault(await bind(conflict), "STALE_TARGET");
    await verify("#card", "320px", css.indexOf("320px"));
    await js('document.querySelector("#injected").remove()');
    await js('document.querySelector("#card").style.paddingLeft="6px"');
    await js("new Promise(r=>requestAnimationFrame(()=>r()))");
    const shorthand = await pick("#card");
    fault(await bind(shorthand, "padding"), "AMBIGUOUS_SOURCE");
    assert.equal(ok(await bind(shorthand)).span.start, css.indexOf("320px"));
    await js('document.querySelector("#card").removeAttribute("style")');
    await js(
      'document.querySelector("#card").animate([{width:"310px"},{width:"320px"}],100000).pause()',
    );
    await js("new Promise(r=>requestAnimationFrame(()=>r()))");
    const animated = await pick("#card");
    fault(await bind(animated), "AMBIGUOUS_SOURCE");
    assert.equal(
      ok(await bind(animated, "height")).span.start,
      css.lastIndexOf("40px"),
    );
    await js("document.getAnimations().forEach(a=>a.cancel())");
    const pending = await pick("#card");
    const slow = bind(pending);
    await session.select({ x: -1, y: -1 });
    fault(await slow, "STALE_TARGET");
    assert.deepEqual(
      await js("[typeof require,typeof process,typeof window.quil]"),
      ["undefined", "undefined", "undefined"],
    );
    await js(
      '(()=>{const f=document.createElement("iframe"); f.id="foreign"; f.srcdoc="<div>Child</div>"; document.body.prepend(f)})()',
    );
    await assert.rejects(pick("#foreign"), /STALE_TARGET/);
    await js('document.querySelector("#foreign").remove()');
    const timings = [];
    for (let i = 0; i < 20; i++) {
      const start = performance.now();
      await pick("#card");
      timings.push(performance.now() - start);
    }
    console.log(
      "20 warm selections, p95 ms",
      timings.sort((a, b) => a - b)[18].toFixed(1),
    );
    const detached = await pick("#card");
    wc.debugger.detach();
    fault(await bind(detached), "BRIDGE_UNAVAILABLE");
    assert.deepEqual(listeners(), initial);
    session = ok(await mapper.attachElectron(wc, origin));
    await resize(900);
    const timeoutTarget = await pick("#card");
    const transport = wc.debugger;
    const send = transport.sendCommand.bind(transport);
    const delayed = Promise.withResolvers();
    const sendDescriptor = Object.getOwnPropertyDescriptor(
      transport,
      "sendCommand",
    );
    Object.defineProperty(transport, "sendCommand", {
      configurable: true,
      value: (method, ...args) =>
        method === "CSS.getMatchedStylesForNode"
          ? delayed.promise
          : send(method, ...args),
    });
    try {
      fault(await bind(timeoutTarget), "TIMEOUT");
      delayed.reject(Error("late reply"));
      assert.deepEqual(listeners(), initial);
      assert.equal(wc.debugger.isAttached(), false);
    } finally {
      if (sendDescriptor)
        Object.defineProperty(transport, "sendCommand", sendDescriptor);
      else delete transport.sendCommand;
    }
    for (let i = 0; i < 3; i++) {
      session = ok(await mapper.attachElectron(wc, origin));
      await resize(900);
      await pick("#card");
      await session.detach();
      assert.deepEqual(listeners(), initial);
      assert.equal(wc.debugger.isAttached(), false);
    }
    session = ok(await mapper.attachElectron(wc, origin));
    await resize(900);
    const old = await pick("#card");
    await load();
    fault(await bind(old), "BRIDGE_UNAVAILABLE");
    assert.deepEqual(listeners(), initial);
    session = ok(await mapper.attachElectron(wc, origin));
    await resize(900);
    const closed = await pick("#card");
    assert.deepEqual(errors, []);
    win.destroy();
    fault(await bind(closed), "BRIDGE_UNAVAILABLE");
    fault(await mapper.attachElectron(wc, origin), "BRIDGE_UNAVAILABLE");
    assert.deepEqual(await bytes(), original);
  } finally {
    await mapper.close();
    win?.destroy();
    await server?.close();
    await rm(dir, { recursive: true, force: true });
  }
}
app.on("window-all-closed", () => {});
process.on("unhandledRejection", (error) => {
  console.error(error);
  app.exit(1);
});
setTimeout(() => {
  console.error("Timed out");
  app.exit(1);
}, 30000);
app
  .whenReady()
  .then(run)
  .then(
    () => {
      console.log("PASS: Electron CSS evidence and cleanup");
      app.exit(0);
    },
    (e) => {
      console.error(e);
      app.exit(1);
    },
  );

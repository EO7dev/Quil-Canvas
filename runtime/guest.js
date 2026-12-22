// Served only inside the imported Vite document. No studio credential or Node API.
import { createHotContext } from "/@vite/client";
const hot = createHotContext(import.meta.url);
const doc = crypto.randomUUID();
let channel,
  phase = "loading",
  timer,
  fault = false,
  draft;
let liveState = "loading",
  generation = 1;
const inspection = createInspection(
  (packet) =>
    channel?.postMessage({
      ...packet,
      doc,
      routeInstance: inspection.context().routeInstance,
      generation,
    }),
  () =>
    liveState === "live" &&
    !fault &&
    !document.querySelector("vite-error-overlay"),
);
const finished = new Set();
const route = () =>
  location.pathname +
  (location.hash.startsWith("#/") ? location.hash.split("?")[0] : "");
let previousRoute = route();
function report() {
  const before = inspection.context().routeInstance;
  inspection.navigation();
  if (
    previousRoute !== route() ||
    before !== inspection.context().routeInstance
  ) {
    clear();
    previousRoute = route();
  }
  const root = document.querySelector("#root,#app") ?? document.body;
  const rendered =
    root &&
    [...root.children].some(
      (el) =>
        !el.matches("script,style,link,vite-error-overlay") &&
        el.getClientRects().length,
    );
  const state =
    fault || document.querySelector("vite-error-overlay")
      ? "failed"
      : phase === "rebuilding"
        ? phase
        : rendered
          ? "live"
          : "loading";
  liveState = state;
  if (state === "failed") inspection.reset();
  channel?.postMessage({
    kind: "state",
    routeInstance: inspection.context().routeInstance,
    doc,
    route: route(),
    state,
    moving: document.getAnimations().some((a) => a.playState === "running"),
    scenarios: [...document.querySelectorAll("meta[name=quil-scenario]")]
      .slice(0, 24)
      .map((m) => m.content),
  });
  inspection.schedule();
}
function failed() {
  fault = true;
  report();
}
window.addEventListener("error", failed);
window.addEventListener("unhandledrejection", failed);
hot.on("vite:error", failed);
hot.on("vite:beforeUpdate", () => {
  clear();
  inspection.rollback();
  phase = "rebuilding";
  report();
});
hot.on("vite:afterUpdate", () => {
  fault = false;
  phase = "live";
  report();
});
hot.on("vite:ws:disconnect", failed);
function clear() {
  if (!draft) return;
  const { node, property, value, priority, command } = draft;
  node.style.setProperty(property, value, priority);
  finished.add(command);
  draft = undefined;
}
// Legacy v0.6 evidence is allowed only for an unambiguous emitted site.
// Selection, hit testing and inspection exclusively use mounted handles.
function resolveNode(id) {
  const mounted = inspection.lookup(id);
  if (mounted) return mounted;
  if (
    ![...(globalThis.__quilLoaded?.values() ?? [])].some((entry) =>
      entry.sites?.includes(id),
    )
  )
    return null;
  const nodes = document.querySelectorAll(
    '[data-quil-site="' + CSS.escape(id) + '"]',
  );
  return nodes.length === 1 ? nodes[0] : null;
}
function measure(check) {
  if (
    !check ||
    typeof check.instance !== "string" ||
    !check.instance ||
    !Number.isSafeInteger(check.width) ||
    check.width < 1 ||
    check.width > 10000
  )
    return;
  const node = resolveNode(check.instance);
  if (!node) return;
  const style = getComputedStyle(node),
    px = check.width + "px";
  if (
    style.width !== px ||
    node.getBoundingClientRect().width !== check.width ||
    !node.checkVisibility({
      opacityProperty: true,
      visibilityProperty: true,
    }) ||
    (check.className !== undefined &&
      (typeof check.className !== "string" ||
        !/^\S+$/.test(check.className) ||
        !node.classList.contains(check.className))) ||
    (check.inline && node.style.width !== px) ||
    (check.variable !== undefined &&
      (!/^--[\w-]+$/.test(check.variable) ||
        style.getPropertyValue(check.variable).trim() !== px))
  )
    return;
  return node;
}
function matchesSource(entry, node) {
  if (!entry.css) return entry.sites?.includes(node.dataset.quilSite);
  if (!entry.style?.sheet || node.style.width) return false;
  function matches(rules) {
    return [...rules].some((rule) => {
      if (
        rule instanceof CSSMediaRule &&
        !matchMedia(rule.conditionText).matches
      )
        return false;
      if (rule instanceof CSSSupportsRule && !CSS.supports(rule.conditionText))
        return false;
      if (rule instanceof CSSStyleRule)
        return !!rule.style.width && node.matches(rule.selectorText);
      return rule.cssRules && matches(rule.cssRules);
    });
  }
  try {
    return matches(entry.style.sheet.cssRules);
  } catch {
    return false;
  }
}
async function appearanceProof(data, port) {
  const entry = globalThis.__quilLoaded?.get(data.file);
  if (!entry || !entry.output || !entry.revision) return;
  const peers = data.appearance.peers ?? [];
  if (!Array.isArray(peers) || peers.length > 64) return;
  const checks = [data.appearance, ...peers];
  const nodes = checks.map(measure);
  if (nodes.includes(undefined) || new Set(nodes).size !== nodes.length) return;
  for (let i = 0; i < 2; i++) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    if (
      !matchesSource(entry, nodes[0]) ||
      port !== channel ||
      draft ||
      fault ||
      phase === "rebuilding" ||
      route() !== data.route ||
      document.querySelector("vite-error-overlay") ||
      globalThis.__quilLoaded?.get(data.file) !== entry ||
      (entry.css &&
        (!entry.style?.isConnected ||
          !entry.style.sheet ||
          entry.style.sheet.disabled ||
          entry.style.textContent !== entry.text)) ||
      nodes.some((node) =>
        motionOf(node).some(
          (key) => !["color", "background-color"].includes(key),
        ),
      ) ||
      checks.some((check, index) => measure(check) !== nodes[index])
    )
      return;
  }
  port.postMessage({
    kind: "proof",
    doc,
    transaction: data.transaction,
    file: data.file,
    revision: entry.revision,
    output: entry.output,
    instance: data.appearance.instance,
    width: data.appearance.width,
    request: data.request,
  });
}
async function receive(data, port) {
  if (port !== channel || data?.doc !== doc || data.route !== route()) return;
  if (data.kind === "sync") {
    if (
      Number.isSafeInteger(data.generation) &&
      data.generation >= generation
    ) {
      generation = data.generation;
      inspection.force();
    }
    return;
  }
  if (data.kind === "inspection") {
    const response =
      data.generation === generation
        ? await inspection.request(data)
        : { error: "STALE_TARGET" };
    port.postMessage({
      kind: "inspected",
      doc,
      request: data.request,
      generation,
      routeInstance: inspection.context().routeInstance,
      ...response,
    });
    return;
  }
  const { kind, command, sequence, instance, property, value } = data;
  if (kind === "draft") {
    if (
      typeof command !== "string" ||
      !Number.isSafeInteger(sequence) ||
      sequence < 1 ||
      finished.has(command) ||
      typeof instance !== "string" ||
      !["width", "height", "padding", "border-radius"].includes(property) ||
      !Number.isSafeInteger(value) ||
      value < 0 ||
      value > 10000
    )
      return;
    const node = resolveNode(instance);
    if (!node) return;
    if (
      draft &&
      (draft.command !== command ||
        draft.sequence >= sequence ||
        draft.property !== property ||
        draft.node !== node)
    )
      return;
    draft ??= {
      node,
      command,
      property,
      value: node.style.getPropertyValue(property),
      priority: node.style.getPropertyPriority(property),
    };
    draft.sequence = sequence;
    node.style.setProperty(property, value + "px", "important");
    port.postMessage({
      kind: "applied",
      doc,
      command,
      sequence,
      request: data.request,
    });
  } else if (
    kind === "clear" &&
    draft?.command === command &&
    draft?.sequence === sequence
  ) {
    clear();
    port.postMessage({
      kind: "cleared",
      doc,
      command,
      sequence,
      request: data.request,
    });
  } else if (kind === "prove") {
    if (draft && draft.command !== command) return;
    clear();
    if (data.appearance !== undefined) return appearanceProof(data, port);
    const styles = [
      ...document.querySelectorAll("style[data-vite-dev-id]"),
    ].filter(
      (el) =>
        settings.styles[el.getAttribute("data-vite-dev-id")] === data.file,
    );
    if (styles.length !== 1) return;
    const style = styles[0],
      text = style.textContent;
    const revision = Array.from(
      new Uint8Array(
        await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)),
      ),
      (v) => v.toString(16).padStart(2, "0"),
    ).join("");
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    if (
      draft ||
      fault ||
      phase === "rebuilding" ||
      !style.isConnected ||
      !style.sheet ||
      style.sheet.disabled ||
      style.textContent !== text ||
      data.route !== route() ||
      document.querySelector("vite-error-overlay")
    )
      return;
    port.postMessage({
      kind: "proof",
      doc,
      transaction: data.transaction,
      file: data.file,
      revision,
      request: data.request,
    });
  }
}
addEventListener("message", (event) => {
  const m = event.data;
  if (
    event.source !== parent ||
    event.origin !== settings.studio ||
    m?.kind !== "quil-connect" ||
    m.project !== settings.project ||
    (settings.session
      ? m.session !== settings.session
      : m.bridge !== settings.instance) ||
    typeof m.challenge !== "string" ||
    !event.ports[0]
  )
    return;
  clear();
  inspection.stop();
  generation = 1;
  channel?.close();
  clearInterval(timer);
  const port = (channel = event.ports[0]);
  port.onmessage = (e) => receive(e.data, port).catch(failed);
  port.postMessage({
    kind: "hello",
    inspection: true,
    challenge: m.challenge,
    session: m.session,
    project: settings.project,
    doc,
  });
  report();
  inspection.start();
  timer = setInterval(report, 400);
});

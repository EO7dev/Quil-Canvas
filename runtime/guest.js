const doc = crypto.randomUUID();
let channel,
  phase = "loading",
  timer,
  fault = false,
  draft;
let liveState = "loading",
  generation = 1;
let commandPreview;
let lastContact = performance.now();
const inspection = createInspection(
  (packet) =>
    channel?.postMessage({
      ...packet,
      doc,
      routeInstance: inspection.context().routeInstance,
      generation,
    }),
  () => liveState === "live" && !fault && !previewDriver.failed(),
  previewDriver.excluded,
  () => !draft && !commandPreview?.busy && !commandPreview?.blocked,
  {
    ownsSheet: (sheet) => commandPreview?.ownsSheet(sheet) === true,
    invalidate: () => commandPreview?.invalidate() ?? true,
  },
);
commandPreview = createCommandPreview(
  inspection,
  () => liveState === "live" && !fault && !previewDriver.failed() && !draft,
);
const finished = new Set();
const route = () =>
  location.pathname +
  (location.hash.startsWith("#/") ? location.hash.split("?")[0] : "");
let previousRoute = route();
function report() {
  if (performance.now() - lastContact > 6000) commandPreview.invalidate();
  else commandPreview.check();
  const before = inspection.context().routeInstance;
  inspection.navigation();
  if (
    previousRoute !== route() ||
    before !== inspection.context().routeInstance
  ) {
    commandPreview.invalidate();
    clear();
    previousRoute = route();
  }
  const root = previewDriver.root();
  const rendered =
    root &&
    [...root.children].some(
      (el) =>
        !el.matches("script,style,link," + previewDriver.excluded) &&
        el.getClientRects().length,
    );
  const state =
    fault || previewDriver.failed()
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
  commandPreview.invalidate();
  fault = true;
  report();
}
window.addEventListener("error", failed);
window.addEventListener("unhandledrejection", failed);
previewDriver.subscribe({
  failed,
  before() {
    commandPreview.invalidate("STALE_REVISION");
    clear();
    inspection.rollback();
    phase = "rebuilding";
    report();
  },
  after() {
    fault = false;
    phase = "live";
    report();
  },
});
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
    ![...(previewDriver.modules()?.values() ?? [])].some((entry) =>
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
  const entry = previewDriver.modules()?.get(data.file);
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
      previewDriver.failed() ||
      previewDriver.modules()?.get(data.file) !== entry ||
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
  if (data.generation === generation) lastContact = performance.now();
  if (data.kind === "sync") {
    if (
      Number.isSafeInteger(data.generation) &&
      data.generation >= generation
    ) {
      if (data.generation !== generation) {
        commandPreview.invalidate();
        clear();
      }
      generation = data.generation;
      lastContact = performance.now();
      inspection.force();
    }
    return;
  }
  if (data.kind === "command-preview") {
    const response = data.generation !== generation || data.routeInstance !== inspection.context().routeInstance
      ? { error: "STALE_TARGET" }
      : draft && data.preview?.action !== "cancel"
        ? { error: "BUSY" }
        : commandPreview.request(data.preview);
    port.postMessage({
      kind: "inspected", doc, request: data.request, generation,
      routeInstance: inspection.context().routeInstance, ...response,
    });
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
    if (commandPreview.busy || commandPreview.blocked) return;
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
    if (commandPreview.busy || commandPreview.blocked) return;
    if (draft && draft.command !== command) return;
    clear();
    if (data.appearance !== undefined) return appearanceProof(data, port);
    const styles = previewDriver.styles(data.file);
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
      previewDriver.failed()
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
  commandPreview.invalidate();
  clear();
  inspection.stop();
  generation = 1;
  lastContact = performance.now();
  channel?.close();
  clearInterval(timer);
  const port = (channel = event.ports[0]);
  port.onmessage = (e) => receive(e.data, port).catch(failed);
  port.postMessage({
    kind: "hello",
    inspection: true,
    commandPreview: "padding-v1",
    commandHistoryTarget: "padding-v1",
    challenge: m.challenge,
    session: m.session,
    project: settings.project,
    doc,
  });
  report();
  inspection.start();
  timer = setInterval(report, 400);
});

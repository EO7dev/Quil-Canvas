// Transient scalar samples are keyed by revision-bound opening markers.
// No callbacks, DOM nodes, object values or application state are retained.
const scalarSamples=new Map();
const scalarKey=Symbol.for("quil.preview.scalar.v1");
function captureScalar(site,key,value){
  if(typeof site!=="string"||!/^[a-f0-9-]{36}$/.test(site)||typeof key!=="string"||!/^[a-zA-Z][a-zA-Z0-9.]{0,63}$/.test(key))return;
  if(!(typeof value==="boolean"||Number.isFinite(value)||typeof value==="string"&&value.length<=128&&/^[a-zA-Z0-9#%, .:/()_-]+$/.test(value)))return;
  if(!scalarSamples.has(site)&&scalarSamples.size>=512)scalarSamples.delete(scalarSamples.keys().next().value);
  const row=scalarSamples.get(site)??new Map();
  if(!row.has(key)&&row.size>=64)return;
  const samples=row.get(key)??[];
  if(!Object.is(samples.at(-1)?.value,value)){
    samples.push({value,at:performance.now()});if(samples.length>8)samples.shift()
  }
  row.set(key,samples);scalarSamples.set(site,row)
}
if(!Object.hasOwn(globalThis,scalarKey))Object.defineProperty(globalThis,scalarKey,{configurable:true,value:captureScalar});
addEventListener("pagehide",()=>scalarSamples.clear());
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
    samples: site=>Object.fromEntries(scalarSamples.get(site)??[]),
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
// One in-memory reload handoff. Automatic matching is limited to search
// controls. Apps can also supply a versioned, validated UI checkpoint.
const continuity = (() => {
  const dirty = new WeakSet();
  let enabled = false, interrupted = false;
  const simplePath = () => !location.search && !location.hash;
  function adapter() {
    const a = globalThis.__quilReload;
    if (a && typeof a.save === "function" && typeof a.restore === "function" &&
        typeof a.key === "string" && /^[a-zA-Z][a-zA-Z0-9_.-]{0,63}$/.test(a.key)) return a;
  }
  function checkpoint() {
    try {
      const a = adapter();
      if (!a) return [];
      const value = a.save();
      // No arbitrary object serialization or asynchronous pagehide work.
      if (typeof value === "string" && value.length <= 2048) return [[a.key,"checkpoint",value]];
    } catch { /* An application checkpoint is optional. */ }
    return [];
  }
  function controls() {
    const fields = new Map();
    const nodes = document.querySelectorAll("[data-quil-preserve],input[type=search],input[id],input[name]");
    if (nodes.length > 512) return fields;
    for (const el of nodes) {
      const explicit = el.getAttribute("data-quil-preserve");
      const name = explicit ?? (el.id || el.name);
      if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(name)) continue;
      if (explicit === null && (el.type !== "search" &&
          !(el.type === "text" && /^(search|query|filter|q)$/i.test(name)))) continue;
      const key = explicit !== null ? "marked:"+name : "search:"+JSON.stringify([el.id,el.name,el.form?.id||""]);
      if (key.length>256) continue;
      const valid =
        !fields.has(key) && (el instanceof HTMLTextAreaElement ||
        (el instanceof HTMLInputElement && ["text","search"].includes(el.type))) &&
        !el.defaultValue && !el.readOnly && !el.matches(":disabled,:autofill") &&
        !el.closest("[data-quil-private],[hidden],[inert]") &&
        !el.form?.querySelector('input[type=password],input[autocomplete^="cc-"]') &&
        el.getClientRects().length>0 &&
        (!el.autocomplete || el.autocomplete === "off") &&
        !/password|passcode|secret|token|credit|card|cvv|otp|pin|payment/i.test(
          [key, el.id, el.name, el.placeholder].join(" "));
      fields.set(key, valid ? el : null);
      if (fields.size>32) return new Map();
    }
    return fields;
  }
  addEventListener("input", e => {
    if (e.isTrusted) {
      interrupted = true;
      if (enabled && (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) dirty.add(e.target);
    }
  }, true);
  for (const event of ["pointerdown","keydown","wheel","touchstart"])
    addEventListener(event, () => { interrupted = true; }, {once:true,passive:true,capture:true});
  addEventListener("pagehide", () => {
    if (!enabled || !simplePath() || fault) return;
    const fields = checkpoint();
    for (const [key, el] of controls())
      if (fields.length < 32 && el && dirty.has(el) && el.value && el.value.length <= 2048)
        fields.push([key, el.type, el.value]);
    channel?.postMessage({kind:"leaving", doc, route:route(), fields, scroll:[scrollX,scrollY]});
  });
  return {
    start(active) {
      enabled = active;
      return enabled && simplePath() && performance.getEntriesByType("navigation")[0]?.type === "reload";
    },
    restore(data) {
      const end = performance.now()+3000;
      let saved = data.fields.find(row=>row[1]==="checkpoint");
      const pending = new Map(data.fields.filter(row=>row[1]!=="checkpoint").map(([key,type,value])=>[key,{type,value}]));
      let scrolled = !!(scrollX || scrollY);
      function attempt() {
        if (!enabled || interrupted || fault || !simplePath() || route() !== data.route ||
            performance.now()>end) return;
        if (saved) {
          try {
            const a = adapter();
            if (a) {
              const [key,,value] = saved;
              saved = null;
              if (a.key === key) a.restore(value);
            }
          } catch { saved = null; }
        }
        for (const [key, el] of controls()) {
          const entry = pending.get(key);
          if (!entry) continue;
          pending.delete(key);
          if (!el || el.type !== entry.type || el.value || dirty.has(el) ||
              (el.maxLength >= 0 && entry.value.length > el.maxLength)) continue;
          el.value = entry.value;
          dirty.add(el);
        }
        if (!scrolled && document.documentElement.scrollHeight >= data.scroll[1]+innerHeight) {
          scrollTo(...data.scroll);
          scrolled = true;
        }
        if (saved || pending.size || !scrolled) setTimeout(attempt,100);
      }
      attempt();
    }
  };
})();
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
    scalarSamples.clear();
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
  if (data.kind === "restore-fields") return continuity.restore(data);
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
      : (draft || inspection.transporting()) && data.preview?.action !== "cancel"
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
    if (inspection.transporting() || commandPreview.busy || commandPreview.blocked) return;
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
    if (inspection.transporting() || commandPreview.busy || commandPreview.blocked) return;
    if (draft && draft.command !== command) return;
    clear();
    if (data.appearance !== undefined) return appearanceProof(data, port);
    const styles = previewDriver.styles(data.file);
    if (styles.length !== 1) return;
    const style = styles[0],
      text = style.textContent;
    const source = authoredStyleText(previewDriver.modules()?.get(data.file), style, text);
    const revision = Array.from(
      new Uint8Array(
        await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source)),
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
  // A draft iframe has no editing channel. Reply only to its Studio parent.
  if (event.source === parent && event.origin === settings.studio &&
      m?.kind === "quil-draft-probe" && typeof m.id === "string") {
    const root = previewDriver.root();
    const mounted = root && [...root.querySelectorAll("*")].some(el =>
      !el.closest("nextjs-portal,vite-error-overlay,script,style") &&
      Object.keys(el).some(k => k.startsWith("__reactFiber$")) &&
      el.checkVisibility({opacityProperty:true,visibilityProperty:true}) &&
      el.getClientRects().length && el.offsetWidth && el.offsetHeight);
    parent.postMessage({kind:"quil-draft-state", id:m.id,
      state:fault || previewDriver.failed() ? "failed" : mounted ? "ready" : "loading"
    }, settings.studio);
    return;
  }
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
    reloaded: continuity.start(m.continuity === true),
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

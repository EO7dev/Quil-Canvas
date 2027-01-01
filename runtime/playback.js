// Providers are reviewed development code in the guest, never MCP-supplied functions.
function createPlayback(changed) {
  let activationEpoch = 0;
  let restoring = null,
    active = null,
    blocked = false,
    paused = [],
    pending = false;
  function currentProvider(record) {
    const providers = globalThis.__quilOfflineCases;
    return (
      providers instanceof Map &&
      providers.get(record.item.adapter) === record.provider
    );
  }
  function fingerprint() {
    const nodes = document.querySelectorAll("[data-quil-evidence]");
    if (nodes.length > 128) throw Error("EVIDENCE_LIMIT");
    return JSON.stringify(
      [...nodes].map((n) => n.getAttribute("data-quil-evidence")),
    );
  }
  const markers = (s) =>
    [...document.querySelectorAll("[data-quil-evidence]")].filter(
      (el) => el.getAttribute("data-quil-evidence") === s.expected,
    );
  function evidence(s) {
    const matches = markers(s);
    if (matches.length !== 1) return false;
    const node = matches[0],
      rect = node.getBoundingClientRect();
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      node.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    );
  }
  function resume() {
    for (const a of paused) if (a.playState === "paused") a.play();
    paused = [];
  }
  function reset() {
    resume();
    if (restoring) return restoring;
    const old = active;
    if (!old) return Promise.resolve(!blocked);
    active = null;
    // Reserve the transition before aborting. React can commit restoration
    // after a batched update. Require two consecutive matching samples.
    restoring = Promise.resolve().then(async () => {
      try {
        old.controller.abort();
        if (!currentProvider(old)) throw Error("PROVIDER_REPLACED");
        const result = old.provider.restore(old.snapshot);
        if (result !== true) {
          Promise.resolve(result).catch(() => {});
          blocked = true;
        } else {
          let stable = 0;
          const deadline = performance.now() + 1200;
          while (performance.now() < deadline) {
            await new Promise((resolve) => setTimeout(resolve, 16));
            if (!currentProvider(old) || performance.now() >= deadline) break;
            stable = fingerprint() === old.before ? stable + 1 : 0;
            if (stable >= 2) break;
          }
          if (stable < 2) blocked = true;
        }
      } catch {
        blocked = true;
      } finally {
        restoring = null;
      }
      return !blocked;
    });
    changed();
    return restoring;
  }
  function status() {
    if (blocked) return "reset failed";
    if (restoring) return "restoring";
    if (!active) return null;
    return pending
      ? "activating"
      : currentProvider(active) && evidence(active.item)
        ? "verified"
        : "unverified";
  }
  async function run(m, el) {
    const s = m.scenario;
    if (m.action === "motion") {
      if (paused.length) {
        resume();
        return { value: "resumed" };
      }
      if (!el) return { error: "STALE_TARGET" };
      paused = el.getAnimations().filter((a) => a.playState === "running");
      if (!paused.length) return { error: "UNSUPPORTED" };
      for (const a of paused) a.pause();
      return { value: "paused" };
    }
    if (m.action === "reset_scenario") {
      if (s?.id && active && s.id !== active.item.id)
        return { error: "STALE_TARGET" };
      return (await reset())
        ? { value: "restored" }
        : { error: "RESET_FAILED" };
    }
    if (blocked) return { error: "RESET_FAILED" };
    if (pending || restoring) return { error: "BUSY" };
    if (
      !s ||
      s.stale ||
      s.route !==
        location.pathname +
          (location.hash.startsWith("#/") ? location.hash.split("?")[0] : "")
    )
      return { error: "WRONG_ROUTE" };
    if (m.action === "verify_scenario")
      return active?.item.id === s.id &&
        active?.item.version === s.version &&
        currentProvider(active) &&
        evidence(s)
        ? { value: "verified" }
        : { error: "UNVERIFIED" };
    if (active) return { error: "BUSY" };
    const providers = globalThis.__quilOfflineCases;
    const provider =
      providers instanceof Map ? providers.get(s.adapter) : undefined;
    if (
      !provider ||
      provider.offline !== true ||
      !provider.cases?.some(
        (c) =>
          c.kind === s.kind &&
          c.fixture === s.fixture &&
          c.expected === s.expected &&
          c.id === s.id,
      ) ||
      typeof provider.restore !== "function"
    )
      return { error: "UNSUPPORTED" };
    if (markers(s).length) return { error: "UNVERIFIED" };
    pending = true;
    let record;
    try {
      const snapshot = provider.capture();
      if (snapshot?.then) {
        Promise.resolve(snapshot).catch(() => {});
        throw Error();
      }
      record = {
        activation: ++activationEpoch,
        before: fingerprint(),
        provider,
        snapshot,
        item: s,
        controller: new AbortController(),
        url: location.href,
      };
      active = record;
      changed();
      const outcome = provider.apply(s.fixture, record.controller.signal);
      if (outcome !== true) {
        Promise.resolve(outcome).catch(() => {});
        throw Error();
      }
      const end = performance.now() + 1600;
      let consecutive = 0;
      while (
        active === record &&
        performance.now() < end &&
        record.url === location.href
      ) {
        await new Promise((r) => setTimeout(r, 20));
        if (
          active !== record ||
          location.href !== record.url ||
          !currentProvider(record)
        )
          break;
        consecutive = evidence(s) ? consecutive + 1 : 0;
        if (consecutive >= 2 && performance.now() < end)
          return { value: "verified" };
      }
    } catch {
      /* A provider fault never proves activation. */
    } finally {
      pending = false;
    }
    if (record && active === record && !(await reset()))
      return { error: "RESET_FAILED" };
    if (restoring) await restoring;
    return { error: blocked ? "RESET_FAILED" : "UNVERIFIED" };
  }
  return {
    run,
    reset,
    resume,
    status,
    motionFor: node => {
      if(!active || status()!=="verified")return;
      const handles=active.provider.motionControls;
      return handles instanceof WeakMap?handles.get(node):undefined;
    },
    mappingState: () =>
      active
        ? {
            activation: active.activation,
            version: active.item.version,
            id: active.item.id,
          }
        : null,
    id: () => active?.item.id,
    reconcile(items) {
      if (
        active &&
        (!currentProvider(active) ||
          !items.some(
            (r) =>
              !r.stale &&
              r.id === active.item.id &&
              r.version === active.item.version,
          ))
      )
        reset();
    },
  };
}


// Persistent visual pseudo-state playback for the selected CSS Module class.
// Do not dispatch synthetic input events, patch Element.matches, focus or
// disable an application control. Native state and visual preview differ.
// CSSOM selectors are extended in place (same cascade order/specificity);
// the temporary marker and selector changes never enter authored files.
const interactionKinds = ["hover", "focus", "focus-visible", "active", "disabled"];
const interactionAttribute = "data-quil-interaction-preview";
const interactionRules = new WeakMap();
function authoredInteractionSelector(rule) {
  const owned = interactionRules.get(rule);
  return owned && owned.applied === rule.selectorText ? owned.original : rule.selectorText;
}
function createInteractionPreview(ownsSheet = () => false) {
  let active = null, blocked = false;
  const fail = (error) => ({ error });
  function inventory() {
    // Only the private draft controller may identify its exact temporary
    // sheet. Unrelated adopted stylesheets still invalidate this evidence.
    if (Array.from(document.adoptedStyleSheets).some((sheet) => !ownsSheet(sheet)))
      throw Error("UNSUPPORTED");
    const sheets = Array.from(document.styleSheets);
    const rules = [];
    let total = 0, bytes = 0;
    function visit(sheet, list, nested) {
      for (const rule of list) {
        if (++total > 2048) throw Error("UNSUPPORTED");
        const text = rule.cssText;
        bytes += text.length;
        if (bytes > 500000) throw Error("UNSUPPORTED");
        if (rule instanceof CSSImportRule) throw Error("UNSUPPORTED");
        if (rule instanceof CSSStyleRule) {
          rules.push({ sheet, rule, nested, selector: rule.selectorText, style: rule.style.cssText });
          if (rule.cssRules?.length) visit(sheet, rule.cssRules, true);
        } else if (rule.cssRules && !(rule instanceof CSSKeyframesRule)) {
          visit(sheet, rule.cssRules, true);
        }
      }
    }
    for (const sheet of sheets) {
      if (!sheet.disabled) visit(sheet, sheet.cssRules, Boolean(sheet.media.mediaText));
    }
    return { sheets, rules };
  }
  function sameInventory(a,b) {
    return a.sheets.length === b.sheets.length && a.sheets.every((s,i)=>s===b.sheets[i]) &&
      a.rules.length === b.rules.length && a.rules.every((r,i)=>{
        const other=b.rules[i];
        return r.rule===other.rule && r.sheet===other.sheet && r.nested===other.nested &&
          r.selector===other.selector && r.style===other.style;
      });
  }
  function clear() {
    const old=active;
    if (!old) return !blocked;
    active=null;
    let ok=true;
    // Remove only the exact selector changes that Quil still owns.
    // Do not overwrite an external CSSOM or marker change.
    for (const entry of old.edits) {
      try {
        if (entry.rule.selectorText!==entry.applied) {ok=false;continue;}
        entry.rule.selectorText=entry.original;
        if (entry.rule.selectorText!==entry.original) ok=false;
      } catch {ok=false;}
      finally {interactionRules.delete(entry.rule);}
    }
    try {
      if (old.node.getAttribute(interactionAttribute)!==old.token) ok=false;
      else old.node.removeAttribute(interactionAttribute);
    } catch {ok=false;}
    if(!ok)blocked=true;
    return ok;
  }
  function read(node, modules, deep=false) {
    if (!active || node!==active.node || blocked) return null;
    const a=active;
    try {
      const entry=modules.find(([file])=>file===a.file)?.[1];
      if (!node.isConnected || node.getRootNode()!==document ||
          !node.matches(a.base) || node.getAttribute(interactionAttribute)!==a.token ||
          !entry?.moduleCss || entry.revision!==a.revision ||
          entry.style!==a.sheet.ownerNode || entry.style.sheet!==a.sheet ||
          !entry.style.isConnected || entry.text!==entry.style.textContent ||
          a.sheet.disabled || a.sheet.media.mediaText ||
          !a.edits.every(e=>e.rule.selectorText===e.applied &&
            e.rule.style.cssText===e.style && node.matches(e.applied))) return null;
      if(deep && (!sameInventory(a.expected,inventory()) ||
          document.querySelectorAll("["+interactionAttribute+"]").length!==1))return null;
      return {kind:a.kind,token:a.token,file:a.file,revision:a.revision,authored:a.edits.length>0};
    }catch{return null;}
  }
  function pin(node,kind,modules) {
    if (!clear()) return fail("RESET_FAILED");
    if (kind==="clear") return {value:null};
    if (!interactionKinds.includes(kind)) return fail("INVALID_INPUT");
    if (!node?.isConnected || node.getRootNode()!==document || !node.getClientRects().length ||
        !(node instanceof HTMLElement || node instanceof SVGElement) ||
        node.closest("input,textarea,select,[contenteditable],[data-quil-private]") ||
        node.localName.includes("-") || node.hasAttribute("is") ||
        !layoutStable(node)) return fail("UNSUPPORTED");
    try {
      if(document.querySelector("["+interactionAttribute+"]"))return fail("UNSUPPORTED");
      const initial=inventory();
      if(initial.rules.some(r=>r.selector.includes(interactionAttribute)))return fail("UNSUPPORTED");
      const bases=initial.rules.flatMap(r=>{
        if(r.nested || !/^\.[\w-]+$/.test(r.selector) || !node.matches(r.selector))return [];
        const item=modules.find(([,m])=>m.moduleCss&&m.style===r.sheet.ownerNode);
        return item?[{...r,file:item[0],entry:item[1]}]:[];
      });
      if(bases.length!==1)return fail("UNSUPPORTED");
      const base=bases[0];
      if(base.entry.text!==base.entry.style.textContent || base.entry.style.sheet!==base.sheet)
        return fail("STALE_REVISION");
      const edits=[];
      for(const r of initial.rules){
        if(!/:(hover|focus-visible|focus-within|focus|active|disabled)\b/.test(r.selector))continue;
        const simple=/^(\.[\w-]+):(hover|focus-visible|focus|active|disabled)$/.exec(r.selector);
        // Complex/compound, nested, global and competing state rules are
        // not proven by the current CSS Module source adapter.
        if(!simple)return fail("UNSUPPORTED");
        if(!node.matches(simple[1]))continue;
        if(r.sheet!==base.sheet || r.nested || simple[1]!==base.selector)return fail("UNSUPPORTED");
        if(simple[2]===kind){
          if(edits.length || r.rule.cssRules?.length ||
            [...r.rule.style].some(k=>/^(all|animation|transition|content)(-|$)/.test(k)))
            return fail("UNSUPPORTED");
          edits.push({rule:r.rule,original:r.selector,style:r.style});
        }
      }
      const token=crypto.randomUUID(), marker="["+interactionAttribute+'="'+token+'"]';
      active={node,kind,token,file:base.file,revision:base.entry.revision,sheet:base.sheet,
        base:base.selector,edits:[],expected:null};
      node.setAttribute(interactionAttribute,token);
      for(const edit of edits){
        const selector=base.selector+":is(:"+kind+", "+marker+")";
        // Record a change before subsequent checks so errors can restore it.
        edit.rule.selectorText=selector;
        const owned={...edit,applied:edit.rule.selectorText};
        active.edits.push(owned);
        interactionRules.set(edit.rule,owned);
        if(owned.applied===edit.original || !node.matches(owned.applied))throw Error("UNVERIFIED");
      }
      active.expected=inventory();
      const proof=read(node,modules,true);
      if(!proof || !node.getClientRects().length)throw Error("UNVERIFIED");
      return {value:{kind,authored:proof.authored}};
    }catch{
      return fail(clear()?"UNVERIFIED":"RESET_FAILED");
    }
  }
  return {pin,clear,read,get node(){return active?.node??null;},get blocked(){return blocked;}};
}

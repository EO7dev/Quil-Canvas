// Lives inside the guest module. No DOM markers or source authority are added.
function createInspection(send, live) {
  const ids = new WeakMap(),
    refs = new Map(),
    history = new WeakMap();
  let opaque = [],
    lost = false;
  let mode = "interact",
    selection = null,
    hover = null,
    flash = null,
    flashTimer;
  let previous = "",
    previousBox = "",
    previousState = "",
    layout = 0,
    state = 0;
  let routeInstance = crypto.randomUUID(),
    locationKey = location.href,
    sequence = 0;
  let raf = 0,
    active = false;
  const keys =
    "width height min-width min-height max-width max-height box-sizing margin-top margin-right margin-bottom margin-left padding-top padding-right padding-bottom padding-left row-gap column-gap overflow-x overflow-y display position top right bottom left flex-direction flex-wrap flex-grow flex-shrink flex-basis align-items align-self justify-content justify-self grid-template-columns grid-template-rows grid-column grid-row font-family font-size font-weight line-height letter-spacing text-align color background-color background-image border-top border-right border-bottom border-left border-radius box-shadow opacity transform".split(
      " ",
    );
  const keyFields = [
    "data-quil-key",
    "data-key",
    "data-index",
    "aria-rowindex",
    "aria-posinset",
  ];
  const keySelector = keyFields.map((k) => "[" + k + "]").join(",");
  function keyOf(el) {
    const owner = el.closest(keySelector);
    return owner
      ? JSON.stringify(keyFields.map((k) => owner.getAttribute(k)))
      : null;
  }
  function site(el) {
    const marker = el.getAttribute("data-quil-site");
    return marker && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(marker)
      ? marker
      : null;
  }
  const box = (el) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    return { x, y, width, height };
  };
  function identify(el) {
    let record = ids.get(el);
    const key = keyOf(el);
    if (
      !record ||
      key !== record.key ||
      record.site !== site(el) ||
      record.route !== routeInstance
    ) {
      if (record) refs.delete(record.id);
      record = {
        id: crypto.randomUUID(),
        key,
        site: site(el),
        route: routeInstance,
      };
      ids.set(el, record);
    }
    if (!refs.has(record.id)) {
      if (refs.size >= 2048) {
        for (const id of refs.keys())
          if (id !== selection && id !== flash) {
            refs.delete(id);
            break;
          }
      }
      refs.set(record.id, new WeakRef(el));
    }
    return record.id;
  }
  function lookup(id) {
    const el = refs.get(id)?.deref();
    if (
      !el?.isConnected ||
      el.ownerDocument !== document ||
      identify(el) !== id ||
      !el.getClientRects().length ||
      getComputedStyle(el).visibility === "hidden"
    )
      return null;
    return el;
  }
  function hit(x, y) {
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return null;
    const el = document.elementFromPoint(x, y);
    return el &&
      !el.matches("html,body,#root,#app,vite-error-overlay,script,style")
      ? el
      : null;
  }
  function target(el) {
    return { instance: identify(el), site: site(el) };
  }
  function context() {
    const scenario = document.querySelector(
      "meta[name=quil-active-scenario]",
    )?.content;
    return {
      layout,
      state,
      routeInstance,
      viewport: { width: innerWidth, height: innerHeight },
      scenario: scenario?.slice(0, 80) || null,
    };
  }
  function observe(el) {
    const bounds = box(el),
      parent = el.parentElement,
      css = getComputedStyle(el),
      parentCSS = parent && getComputedStyle(parent);
    const computed = Object.fromEntries(
      keys.map((k) => [k, css.getPropertyValue(k).slice(0, 256)]),
    );
    const ancestors = [];
    for (
      let p = parent;
      p && p !== document.documentElement && ancestors.length < 24;
      p = p.parentElement
    )
      ancestors.push({ instance: identify(p), tag: p.localName });
    const states = [
      "hover",
      "focus",
      "focus-visible",
      "focus-within",
      "active",
      "checked",
      "disabled",
      "invalid",
      "open",
    ].filter(
      (s) => CSS.supports("selector(:" + s + ")") && el.matches(":" + s),
    );
    for (const k of [
      "busy",
      "expanded",
      "selected",
      "pressed",
      "disabled",
      "invalid",
    ])
      if (el.getAttribute("aria-" + k) === "true") states.push("aria-" + k);
    if (el.closest("dialog[open],[role=dialog]")) states.push("dialog");
    if (el.closest("[aria-busy=true]")) states.push("busy");
    const signal = el
      .closest("[data-quil-state]")
      ?.getAttribute("data-quil-state");
    if (["loading", "empty", "error", "success", "ready"].includes(signal))
      states.push(signal);
    const animated = motionOf(el);
    const parentBounds = parent ? box(parent) : null;
    const geometry = JSON.stringify([
      bounds,
      parentBounds,
      innerWidth,
      innerHeight,
    ]);
    if (previousBox !== geometry) {
      layout++;
      previousBox = geometry;
    }
    const signature = JSON.stringify([
      states,
      animated,
      computed,
      context().scenario,
    ]);
    if (previousState !== signature) {
      state++;
      previousState = signature;
    }
    const prior = history.get(el),
      activeStates = JSON.stringify(states);
    const dynamic = prior?.dynamic ?? new Set();
    if (prior && prior.activeStates !== activeStates) {
      for (const key of keys)
        if (prior.computed[key] !== computed[key] && !animated.includes(key))
          dynamic.add(key);
    }
    history.set(el, { computed, activeStates, dynamic });
    const text =
      el.childNodes.length === 1 &&
      el.firstChild?.nodeType === 3 &&
      !el.closest("input,textarea,select,[contenteditable],[data-quil-private]")
        ? el.firstChild.data.slice(0, 160)
        : null;
    // A single, untransformed grid track has a measurable content box.
    let cell = null;
    if (
      parentCSS?.display === "grid" &&
      /^\d+(\.\d+)?px$/.test(parentCSS.gridTemplateColumns) &&
      /^\d+(\.\d+)?px$/.test(parentCSS.gridTemplateRows) &&
      parentCSS.transform === "none" &&
      parentBounds.width === parent.offsetWidth &&
      ["normal", "start", "stretch"].includes(parentCSS.justifyContent) &&
      ["normal", "start", "stretch"].includes(parentCSS.alignContent)
    ) {
      cell = {
        x:
          parentBounds.x +
          parent.clientLeft +
          parseFloat(parentCSS.paddingLeft) -
          parent.scrollLeft,
        y:
          parentBounds.y +
          parent.clientTop +
          parseFloat(parentCSS.paddingTop) -
          parent.scrollTop,
        width: parseFloat(parentCSS.gridTemplateColumns),
        height: parseFloat(parentCSS.gridTemplateRows),
      };
    }
    return {
      target: target(el),
      tag: el.localName,
      bounds,
      computed,
      ancestors,
      parent: ancestors[0]?.instance ?? null,
      parentDisplay: parentCSS?.display ?? null,
      parentBounds,
      cell,
      text,
      states,
      animated,
      dynamic: [...dynamic],
      context: context(),
    };
  }
  function visibleBox(el) {
    if (!el) return null;
    const rect = box(el);
    let left = 0,
      top = 0,
      right = innerWidth,
      bottom = innerHeight;
    for (let p = el.parentElement; p; p = p.parentElement) {
      const css = getComputedStyle(p),
        b = p.getBoundingClientRect();
      if (css.overflowX !== "visible") {
        left = Math.max(left, b.left);
        right = Math.min(right, b.right);
      }
      if (css.overflowY !== "visible") {
        top = Math.max(top, b.top);
        bottom = Math.min(bottom, b.bottom);
      }
    }
    const x = Math.max(left, rect.x),
      y = Math.max(top, rect.y);
    return {
      x,
      y,
      width: Math.max(0, Math.min(right, rect.x + rect.width) - x),
      height: Math.max(0, Math.min(bottom, rect.y + rect.height) - y),
    };
  }
  function refresh() {
    raf = 0;
    if (!active || !live()) return;
    const node = lookup(selection);
    if (selection && !node) {
      lost = true;
      selection = null;
      size.disconnect();
    }
    const shields =
      mode === "edit"
        ? opaque
            .map((el) => visibleBox(el))
            .filter((b) => b && b.width && b.height)
        : [];
    const observation = node ? observe(node) : null;
    const packet = {
      mode,
      shields,
      observation,
      outline: visibleBox(node),
      hover: visibleBox(lookup(hover)),
      highlight: visibleBox(lookup(flash)),
      lost,
    };
    const next = JSON.stringify(packet);
    if (next !== previous) {
      send({ kind: "selection", sequence: ++sequence, ...packet });
      previous = next;
    }
    if (observation?.animated.length || flash) schedule();
  }
  function schedule() {
    if (active && !raf && (selection || hover || flash || mode === "edit"))
      raf = requestAnimationFrame(refresh);
  }
  function force() {
    previous = "";
    if (raf) cancelAnimationFrame(raf);
    refresh();
  }
  function choose(el) {
    lost = false;
    selection = el ? identify(el) : null;
    hover = flash = null;
    size.disconnect();
    if (el) {
      size.observe(el);
      if (el.parentElement) size.observe(el.parentElement);
    }
    force();
  }
  function reset() {
    mode = "interact";
    lost = false;
    opaque = [];
    selection = hover = flash = null;
    size.disconnect();
    clearTimeout(flashTimer);
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    previous = "";
  }
  function navigation() {
    if (location.href === locationKey) return;
    locationKey = location.href;
    routeInstance = crypto.randomUUID();
    refs.clear();
    reset();
    state++;
  }
  const size = new ResizeObserver(schedule);
  const changes = new MutationObserver((records) => {
    if (!active) return;
    if (
      mode === "edit" &&
      records.some(
        (r) =>
          r.type === "childList" &&
          [...r.addedNodes, ...r.removedNodes].some(
            (n) =>
              n.nodeType === 1 &&
              (n.matches("iframe") || n.querySelector("iframe")),
          ),
      )
    ) {
      opaque = Array.from(document.querySelectorAll("iframe"));
      if (opaque.length > 64) {
        reset();
        force();
        return;
      }
    }
    for (const r of records) {
      for (const removed of r.removedNodes) {
        if (removed.nodeType !== 1) continue;
        // Retire detached trees even when reinserted before the next frame.
        for (const [id, ref] of refs) {
          const el = ref.deref();
          if (!el || removed.contains(el)) {
            refs.delete(id);
            if (el) ids.delete(el);
          }
        }
      }
    }
    schedule();
  });
  changes.observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
  for (const name of [
    "resize",
    "scroll",
    "input",
    "change",
    "focusin",
    "focusout",
    "transitionrun",
    "transitionend",
    "animationstart",
    "animationend",
    "toggle",
  ])
    addEventListener(name, schedule, true);
  function gesture(e) {
    if (!active || mode !== "edit") return;
    if (!live()) {
      e.stopImmediatePropagation();
      if (e.cancelable) e.preventDefault();
      return;
    }
    if (e.type === "pointermove") {
      const el = hit(e.clientX, e.clientY);
      const next = el ? identify(el) : null;
      if (hover !== next) {
        hover = next;
        if (!raf) raf = requestAnimationFrame(refresh);
      }
      schedule();
    }
    if (e.type === "pointerout" && !e.relatedTarget) {
      hover = null;
      force();
    }
    e.stopImmediatePropagation();
    if (
      e.cancelable &&
      !["pointermove", "mousemove", "pointerover", "pointerout"].includes(
        e.type,
      )
    )
      e.preventDefault();
    if (e.type === "click" && e.button === 0) choose(hit(e.clientX, e.clientY));
    if (e.type === "pointerdown" && e.button === 0) {
      const el = hit(e.clientX, e.clientY);
      if (el?.matches(":disabled")) choose(el);
    }
    if (e.type === "dblclick" && e.button === 0) {
      const el = hit(e.clientX, e.clientY);
      const child =
        el &&
        Array.from(el.children).find(
          (c) =>
            c.getClientRects().length &&
            getComputedStyle(c).visibility === "visible",
        );
      if (child) choose(child);
    }
    if (e.type === "keydown" && e.key === "Escape") {
      const parent = lookup(selection)?.parentElement;
      choose(parent && !parent.matches("html,body,#root,#app") ? parent : null);
    }
  }
  for (const type of [
    "click",
    "dblclick",
    "pointerdown",
    "pointerup",
    "pointermove",
    "pointerover",
    "pointerout",
    "mousedown",
    "mouseup",
    "mousemove",
    "mouseover",
    "mouseout",
    "contextmenu",
    "auxclick",
    "touchstart",
    "touchend",
    "keydown",
    "keypress",
    "keyup",
    "beforeinput",
    "submit",
    "dragstart",
    "drop",
    "paste",
    "cut",
  ])
    addEventListener(type, gesture, { capture: true, passive: false });
  function request(m) {
    navigation();
    if (!active || !live() || m.routeInstance !== routeInstance)
      return { error: "STALE_TARGET" };
    const el = lookup(m.instance);
    switch (m.action) {
      case "mode":
        if (!["edit", "interact"].includes(m.mode))
          return { error: "INVALID_INPUT" };
        if (
          m.mode === "edit" &&
          document.querySelectorAll("iframe").length > 64
        )
          return { error: "UNSUPPORTED" };
        mode = m.mode;
        hover = null;
        opaque =
          mode === "edit"
            ? Array.from(document.querySelectorAll("iframe"))
            : [];
        if (mode === "interact") choose(null);
        else force();
        return { value: null };
      case "point": {
        if (!Number.isFinite(m.x) || !Number.isFinite(m.y))
          return { error: "INVALID_INPUT" };
        const node = hit(m.x, m.y);
        return { value: node ? target(node) : null };
      }
      case "context":
        return { value: context() };
      case "selected":
        return { value: lookup(selection) ? observe(lookup(selection)) : null };
      case "inspect":
        return el ? { value: observe(el) } : { error: "STALE_TARGET" };
      case "select":
        if (mode !== "edit" || (m.instance !== null && !el))
          return { error: "STALE_TARGET" };
        choose(el);
        return { value: null };
      case "highlight":
        if (!el || selection !== m.instance) return { error: "STALE_TARGET" };
        flash = selection;
        clearTimeout(flashTimer);
        force();
        flashTimer = setTimeout(() => {
          flash = null;
          force();
        }, 1200);
        return { value: null };
      default:
        return { error: "INVALID_INPUT" };
    }
  }
  return {
    request,
    lookup,
    navigation,
    context,
    reset,
    force,
    schedule,
    start() {
      reset();
      active = true;
      force();
    },
    stop() {
      reset();
      active = false;
    },
  };
}

function motionOf(el) {
  const props = new Set();
  for (let p = el; p; p = p.parentElement) {
    for (const animation of p.getAnimations()) {
      if (animation.playState !== "running" && !animation.pending) continue;
      if (p !== el) {
        props.add("ancestor");
        continue;
      }
      const frames = animation.effect?.getKeyframes?.() ?? [];
      for (const frame of frames)
        for (const key of Object.keys(frame)) {
          if (
            !["offset", "computedOffset", "easing", "composite"].includes(key)
          )
            props.add(key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()));
        }
      if (!props.size) props.add("unknown");
    }
  }
  return [...props].slice(0, 64);
}

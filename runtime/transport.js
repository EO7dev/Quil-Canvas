// Guest-local only. No page event synthesis or application callbacks.
function createTransport(
  valid = () => true,
  motionFor = () => null,
  scenes = createScenes(),
) {
  let group,
    serial = 0,
    raf,
    poisoned = false;
  const handles = new WeakMap(),
    targets = new WeakMap(),
    listeners = new Set();
  const id = (table, x) => {
    if (!table.has(x)) table.set(x, crypto.randomUUID());
    return table.get(x);
  };
  function fail(code = "INVALID_INPUT") {
    throw Object.assign(Error(code), { code });
  }
  function num(x, min, max) {
    if (!Number.isFinite(x) || x < min || x > max) fail();
    return x;
  }
  // CSSOM is incomplete for inaccessible sheets, layers, nesting and containers.
  // Only claim an unopposed simple rule when there is independent computed agreement.
  function explain(el) {
    const keys = [
      "width",
      "height",
      "color",
      "stroke",
      "stroke-width",
      "fill",
      "opacity",
      "transform",
      "font-size",
      "background-color",
      "border-radius",
      "padding-left",
      "padding-right",
    ];
    const css = getComputedStyle(el),
      output = Object.create(null);
    for (const key of keys)
      output[key] = {
        computed: css.getPropertyValue(key),
        attribute: el.getAttribute(key),
        candidates: [],
      };
    let complete = true,
      count = 0;
    function add(style, selector) {
      for (const key of keys) {
        const value = style.getPropertyValue(key);
        if (!value) continue;
        if (output[key].candidates.length >= 32) {
          complete = false;
          continue;
        }
        const tokens = [...value.matchAll(/var\(\s*(--[\w-]+)/g)]
          .slice(0, 10)
          .map((m) => [m[1], css.getPropertyValue(m[1]).slice(0, 160)]);
        output[key].candidates.push({
          selector: selector.slice(0, 240),
          important: !!style.getPropertyPriority(key),
          value: value.slice(0, 240),
          tokens,
        });
      }
      if (style.getPropertyValue("all")) complete = false;
    }
    function inspect(rules) {
      for (const rule of rules) {
        if (++count > 5000) {
          complete = false;
          return;
        }
        if (rule instanceof CSSMediaRule) {
          if (matchMedia(rule.conditionText).matches) inspect(rule.cssRules);
        } else if (rule instanceof CSSSupportsRule) {
          if (CSS.supports(rule.conditionText)) inspect(rule.cssRules);
        } else if (rule instanceof CSSStyleRule) {
          if (rule.cssRules?.length) complete = false;
          if (el.matches(rule.selectorText)) add(rule.style, rule.selectorText);
        } else if (!(
          rule instanceof CSSKeyframesRule || rule instanceof CSSFontFaceRule
        ))
          complete = false;
      }
    }
    for (const sheet of [
      ...document.styleSheets,
      ...document.adoptedStyleSheets,
    ]) {
      if (
        sheet.disabled ||
        (sheet.media?.mediaText && !matchMedia(sheet.media.mediaText).matches)
      )
        continue;
      try {
        inspect(sheet.cssRules);
      } catch {
        complete = false;
      }
    }
    add(el.style, "inline");
    if (el.getAnimations().length || el.getRootNode() !== document)
      complete = false;
    for (const row of Object.values(output)) {
      const [only] = row.candidates;
      row.unopposed =
        complete && row.candidates.length === 1 && only.value === row.computed
          ? only.selector
          : null;
    }
    const control = el.closest("[aria-controls]"),
      linked = control?.getAttribute("aria-controls")?.split(/\s+/) ?? [];
    const controls = linked.slice(0, 16).map((key) => {
      const matches = document.querySelectorAll("#" + CSS.escape(key));
      if (matches.length !== 1)
        return { status: matches.length ? "ambiguous" : "absent" };
      const target = matches[0];
      return {
        status: "linked",
        target: id(targets, target),
        outside: !control.contains(target),
        state: target.getAttribute("data-state"),
        focusWithin: target.contains(document.activeElement),
        role: target.getAttribute("role"),
        hidden: !target.getClientRects().length,
      };
    });
    return {
      complete,
      output,
      controls,
      focused: document.activeElement === el,
      classes: [...el.classList].slice(0, 100),
    };
  }
  function geometry(el) {
    const r = el.getBoundingClientRect(),
      css = getComputedStyle(el),
      svg = el.closest("svg");
    const rect = [r.left, r.top, r.width, r.height];
    const stack = [];
    for (let p = el; p && stack.length < 24; p = p.parentElement) {
      const c = getComputedStyle(p);
      if (
        c.transform !== "none" ||
        c.scale !== "none" ||
        c.rotate !== "none" ||
        c.translate !== "none"
      )
        stack.push({
          matrix: c.transform,
          scale: c.scale,
          rotate: c.rotate,
          translate: c.translate,
          origin: c.transformOrigin,
        });
    }
    const animated = el
      .getAnimations()
      .some((a) => a.pending || ["running", "paused"].includes(a.playState));
    return {
      tag: el.localName,
      at: performance.now(),
      target: id(targets, el),
      site:
        el.closest("[data-quil-site]")?.getAttribute("data-quil-site") ?? null,
      layout:
        el instanceof el.ownerDocument.defaultView.HTMLElement
          ? [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight]
          : null,
      visual: rect,
      scroll: [scrollX, scrollY],
      stack,
      animated,
      transient: !!group || animated || !!stack.length,
      state: el.getAttribute("data-state"),
      slot: el.getAttribute("data-slot"),
      expanded: el.getAttribute("aria-expanded"),
      color: css.color,
      opacity: css.opacity,
      transform: css.transform,
      icon: svg
        ? {
            width: svg.getAttribute("width"),
            height: svg.getAttribute("height"),
            computedWidth: getComputedStyle(svg).width,
            computedHeight: getComputedStyle(svg).height,
            viewBox: svg.getAttribute("viewBox"),
            stroke: getComputedStyle(svg).stroke,
            fill: getComputedStyle(svg).fill,
            strokeWidth: getComputedStyle(svg).strokeWidth,
          }
        : null,
    };
  }
  const media = matchMedia("(prefers-reduced-motion: reduce)");
  // Opt-in only, for disposable offline fixtures that own a public Motion
  // AnimationPlaybackControls handle. No React internals or callback synthesis.
  const controllers = new WeakMap();
  function adapter(el) {
    const c = motionFor(el);
    if (!c) return;
    if (
      !["running", "paused"].includes(c.state) ||
      typeof c.pause !== "function" ||
      typeof c.play !== "function" ||
      !Number.isFinite(c.time) ||
      !Number.isFinite(c.duration) ||
      c.duration <= 0 ||
      c.speed !== 1
    )
      fail("UNSUPPORTED");
    const prior = controllers.get(c);
    if (prior) {
      if (prior.effect.target !== el) fail("STALE_TARGET");
      return prior;
    }
    const a = {
      motion: true,
      timeline: document.timeline,
      effect: {
        target: el,
        getComputedTiming: () => ({ endTime: c.duration * 1000 }),
      },
      get currentTime() {
        return c.time * 1000;
      },
      set currentTime(ms) {
        c.time = ms / 1000;
      },
      get playbackRate() {
        return c.speed;
      },
      get playState() {
        return c.state;
      },
      pause() {
        c.pause();
      },
      play() {
        c.play();
      },
      current: () => motionFor(el) === c,
    };
    controllers.set(c, a);
    return a;
  }
  function list(el, scope) {
    if (!["element", "component", "artboard", "track"].includes(scope)) fail();
    const found =
      scope === "artboard"
        ? document.getAnimations()
        : el.getAnimations({ subtree: scope === "component" });
    const handle = adapter(el);
    if (handle) {
      if (found.some((a) => a.effect?.target === el)) fail("UNSUPPORTED");
      found.push(handle);
    }
    if (found.length > 128) fail("UNSUPPORTED");
    return found.map((a) => {
      const e = a.effect,
        ms = e?.getComputedTiming().endTime;
      const supported =
        e?.target instanceof Element &&
        a.timeline === document.timeline &&
        typeof a.currentTime === "number" &&
        !a.pending &&
        !e.pseudoElement &&
        a.playState !== "idle" &&
        a.playState !== "finished" &&
        a.playbackRate === 1 &&
        (ms === Infinity || (Number.isFinite(ms) && ms > 0));
      return {
        a,
        descriptor: {
          id: id(handles, a),
          target: e?.target ? id(targets, e.target) : null,
          driver: supported ? (a.motion ? "motion" : "browser") : "observe",
          durationMs: Number.isFinite(ms) ? ms : null,
          durationKind:
            ms === Infinity
              ? "infinite"
              : Number.isFinite(ms)
                ? "exact"
                : "unknown",
          state: a.playState,
          channels: [
            ...new Set(
              (e?.getKeyframes?.() ?? []).flatMap((f) => Object.keys(f)),
            ),
          ]
            .filter(
              (k) =>
                !["offset", "computedOffset", "easing", "composite"].includes(
                  k,
                ),
            )
            .slice(0, 32),
          name: a.animationName ?? a.transitionProperty ?? "animation",
          reason: supported ? null : "UNSUPPORTED_CLOCK",
        },
      };
    });
  }
  function snapshot() {
    const g = group;
    return g
      ? {
          id: g.id,
          epoch: g.epoch,
          sequence: g.sequence,
          state: g.state,
          timeMs: g.time,
          durationMs: g.end,
          rate: g.rate,
          direction: g.direction,
          loop: g.loop,
          solo: g.solo,
          tracks: g.items.map((i) => i.id),
          isolated: g.sim,
          driver: g.sim
            ? "reconstructed"
            : g.items[0].a.motion
              ? "motion"
              : "browser",
        }
      : { state: "idle", epoch: serial };
  }
  function publish() {
    for (const l of listeners)
      try {
        l(snapshot());
      } catch {}
  }
  function dispose() {
    cancelAnimationFrame(raf);
    const g = group;
    if (!g) return;
    group = null;
    for (const i of g.items) {
      const a = i.a;
      try {
        if (g.sim) {
          a.cancel();
          continue;
        }
        if (
          (a.motion && !a.current()) ||
          a.playbackRate !== i.rate ||
          a.effect !== i.effect ||
          a.playState === "idle" ||
          (a.playState === "running" && i.owned)
        )
          continue;
        if (!i.owned) continue;
        a.currentTime = i.time;
        if (i.state === "running") a.play();
      } catch {
        poisoned = true;
      }
    }
    g.scene?.close();
    publish();
  }
  function alive(g) {
    return (
      g === group &&
      g.el.isConnected &&
      valid(g.el) &&
      (!g.scene || g.scene.valid()) &&
      g.reduced === media.matches &&
      g.items.every(
        (i) =>
          (!i.a.motion || i.a.current()) &&
          i.a.effect === i.effect &&
          i.effect.target === i.target &&
          i.target.isConnected &&
          i.a.playState !== "idle" &&
          i.a.playState !== "running" &&
          i.a.playbackRate === i.rate,
      )
    );
  }
  function paint(g) {
    for (const i of g.items) {
      const local =
        g.solo && i.id !== g.solo
          ? i.time
          : Math.max(0, Math.min(i.end, g.time - i.offset));
      i.a.currentTime = local;
    }
  }
  function tick(now) {
    const g = group;
    if (!g) return;
    try {
      if (!alive(g)) {
        dispose();
        return;
      }
      if (g.state === "playing") {
        const elapsed = document.hidden ? 0 : Math.max(0, now - g.last);
        g.time += elapsed * g.rate * g.direction;
        const [start, end] = g.loop ?? [0, g.end];
        if (
          (g.time >= end && g.direction > 0) ||
          (g.time <= start && g.direction < 0)
        ) {
          if (g.loop)
            g.time =
              start +
              ((((g.time - start) % (end - start)) + (end - start)) %
                (end - start));
          else {
            g.time = g.direction > 0 ? end : start;
            g.state = "finished";
          }
        }
        paint(g);
        publish();
      }
      g.last = now;
      if (group === g) raf = requestAnimationFrame(tick);
    } catch {
      dispose();
    }
  }
  function build(spec, el) {
    const allowed =
      /^(opacity|transform|transformOrigin|color|backgroundColor|borderColor|borderRadius|boxShadow|filter|width|height|stroke|strokeWidth|strokeDashoffset|strokeDasharray|fill)$/;
    if (
      !spec ||
      !Array.isArray(spec.frames) ||
      spec.frames.length < 2 ||
      spec.frames.length > 256
    )
      fail();
    for (const frame of spec.frames) {
      if (
        !frame ||
        typeof frame !== "object" ||
        !Object.keys(frame).some((k) => k !== "offset")
      )
        fail();
      for (const [k, v] of Object.entries(frame)) {
        if (k === "offset") {
          num(v, 0, 1);
          continue;
        }
        if (
          !allowed.test(k) ||
          (typeof v !== "number" && typeof v !== "string") ||
          String(v).length > 180 ||
          !/^[\w %.,#()+-]+$/.test(String(v)) ||
          /url|image|var\(|expression/i.test(v)
        )
          fail();
        if (
          !CSS.supports(
            k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase()),
            String(v),
          )
        )
          fail("UNSUPPORTED");
      }
    }
    const effect = new KeyframeEffect(el, spec.frames, {
      duration: num(spec.durationMs, 1, 600000),
      fill: "both",
      easing: spec.easing ?? "linear",
    });
    return new Animation(effect, document.timeline);
  }
  function run(el, input, transition = null) {
    let scene;
    try {
      return execute(el, input, transition, () => (scene = scenes.mount()));
    } catch (error) {
      scene?.close();
      throw error;
    }
  }
  function execute(el, input, transition, mount) {
    const { op } = input;
    if (poisoned) fail("RESET_FAILED");
    if (group && !alive(group)) {
      dispose();
      fail("STALE_TARGET");
    }
    if (op === "describe")
      return {
        ...snapshot(),
        geometry: geometry(el),
        evidence: explain(el),
        tracks: list(el, input.scope ?? "element").map((i) => i.descriptor),
        reduced: media.matches,
      };
    if (op === "open") {
      if (group) fail("BUSY");
      if (
        !el.isConnected ||
        !valid(el) ||
        (input.target && input.target !== id(targets, el))
      )
        fail("STALE_TARGET");
      const sim = !!input.simulation || !!transition;
      let scene;
      if (sim && input.targetIds !== undefined) fail();
      const items = [];
      if (sim) {
        scene = mount();
        const copy = transition ? null : scene.add(scenes.capture(el));
        const specs =
          transition ??
          (Array.isArray(input.simulation)
            ? input.simulation
            : [input.simulation]);
        if (!specs.length || specs.length > 32) fail();
        const channels = new Set();
        for (const spec of specs) {
          const a = build(spec, transition ? scene.add(spec.snapshot) : copy);
          for (const key of new Set(
            spec.frames.flatMap((f) => Object.keys(f)),
          )) {
            if (key === "offset") continue;
            if (!transition && channels.has(key)) fail("UNSUPPORTED");
            channels.add(key);
          }
          items.push({
            a,
            id: id(handles, a),
            offset: num(spec.offsetMs ?? 0, 0, 600000),
          });
        }
      } else {
        const all = list(el, input.scope ?? "element"),
          ids = input.targetIds;
        if (
          !Array.isArray(ids) ||
          !ids.length ||
          (input.scope === "track" && ids.length !== 1) ||
          new Set(ids).size !== ids.length ||
          ids.length > 128
        )
          fail();
        for (const key of ids) {
          const item = all.find((x) => x.descriptor.id === key);
          if (!item) fail("STALE_TARGET");
          if (
            item.descriptor.driver === "observe" ||
            item.a.playState === "finished" ||
            item.a.playbackRate !== 1
          )
            fail("UNSUPPORTED");
          items.push({ a: item.a, id: key, offset: 0 });
        }
      }
      if (items.some((i) => i.a.motion) && items.length > 1)
        fail("UNSUPPORTED");
      for (const i of items) {
        const a = i.a;
        Object.assign(i, {
          time: a.currentTime ?? 0,
          rate: a.playbackRate,
          state: a.playState,
          effect: a.effect,
          target: a.effect.target,
          end: a.effect.getComputedTiming().endTime,
        });
      }
      const end = Math.max(...items.map((i) => i.end + i.offset));
      const duration = Number.isFinite(end)
        ? end
        : num(input.windowMs, 1, 600000);
      group = {
        el,
        items,
        sim,
        scene,
        id: crypto.randomUUID(),
        epoch: ++serial,
        sequence: 0,
        time: 0,
        end: duration,
        loop: null,
        solo: null,
        direction: 1,
        state: "paused",
        reduced: media.matches,
        rate: 1,
        last: performance.now(),
      };
      try {
        for (const i of items) {
          i.a.pause();
          i.owned = true;
        }
        paint(group);
        raf = requestAnimationFrame(tick);
      } catch (e) {
        dispose();
        throw e;
      }
      publish();
      return snapshot();
    }
    const g = group;
    if (
      !g ||
      g.el !== el ||
      input.id !== g.id ||
      input.epoch !== g.epoch ||
      !Number.isSafeInteger(input.sequence) ||
      input.sequence <= g.sequence
    )
      fail("STALE_TARGET");
    const actions = [
      "play",
      "pause",
      "resume",
      "replay",
      "reverse",
      "seek",
      "step",
      "rate",
      "loop",
      "solo",
      "reset",
      "dispose",
      "sample",
    ];
    if (!actions.includes(op)) fail();
    if (["play", "resume", "reverse", "replay"].includes(op) && g.reduced)
      fail("UNSUPPORTED");
    if (op === "dispose" || op === "reset") {
      dispose();
      if (poisoned) fail("RESET_FAILED");
      return snapshot();
    }
    if (op === "seek" || op === "step") {
      const value =
        op === "seek"
          ? num(input.ms, -3600000, 3600000)
          : g.time +
            (num(input.frames, -10000, 10000) * 1000) / num(input.fps, 1, 240);
      if (op === "step" && !Number.isInteger(input.frames)) fail();
      g.state = "paused";
      g.time = Math.min(g.end, Math.max(0, value));
    }
    if (op === "loop") {
      if (typeof input.enabled !== "boolean") fail();
      const a = num(input.fromMs ?? 0, 0, g.end),
        b = num(input.toMs ?? g.end, 0, g.end);
      if (a >= b) fail();
      g.loop = input.enabled ? [a, b] : null;
      if (g.loop && (g.time < a || g.time > b)) g.time = a;
    }
    if (op === "rate") {
      if (![0.1, 0.25, 0.5, 1, 2].includes(input.factor)) fail();
      g.rate = input.factor;
    }
    if (op === "solo") {
      if (input.track !== null && !g.items.some((i) => i.id === input.track))
        fail();
      g.solo = input.track;
    }
    if (op === "pause") g.state = "paused";
    if (op === "replay") {
      g.epoch = ++serial;
      g.time = g.loop?.[0] ?? 0;
      g.direction = 1;
    }
    if (op === "reverse") g.direction *= -1;
    if (["play", "resume", "reverse", "replay"].includes(op))
      g.state = "playing";
    g.sequence = input.sequence;
    if (op !== "sample") {
      g.last = performance.now();
      try {
        paint(g);
      } catch {
        dispose();
        fail("RESET_FAILED");
      }
      publish();
    }
    return {
      ...snapshot(),
      geometry: geometry(g.sim ? g.items[0].target : el),
    };
  }
  const visibility = () => {
    if (group) group.last = performance.now();
  };
  document.addEventListener("visibilitychange", visibility);
  addEventListener("pagehide", dispose);
  return {
    run,
    dispose,
    active: () => !!group,
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}

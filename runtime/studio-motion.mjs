// Shared by the host and disposable guest. Keep closure-free for previewModule.
export function motionKernel() {
  const fail = (code = "INVALID_INPUT") => {
    throw Object.assign(Error(code), { reason: code });
  };
  const number = (n, low = -100000, high = 100000) => {
    if (!Number.isFinite(n) || n < low || n > high) fail();
    return n;
  };
  const props =
    "x y z rotate rotateX rotateY rotateZ skewX skewY scale scaleX scaleY opacity width height borderRadius color backgroundColor borderColor boxShadow filter transformOrigin fill stroke strokeWidth pathLength pathSpacing pathOffset".split(
      " ",
    );
  const gestures =
    "initial animate exit whileHover whileTap whileFocus whileDrag whileInView".split(
      " ",
    );
  const recipes = {
    fade: [{ opacity: 0 }, { opacity: 1 }],
    slide: [
      { opacity: 0, y: 20 },
      { opacity: 1, y: 0 },
    ],
    zoom: [{ scale: 0.8 }, { scale: 1 }],
    pop: [
      { scale: 0.6 },
      { scale: 1 },
      { type: "spring", stiffness: 280, damping: 16 },
    ],
    spin: [
      { rotate: 0 },
      { rotate: 360 },
      { duration: 1, repeat: 1, ease: "linear" },
    ],
    pulse: [{ opacity: 1 }, { opacity: [1, 0.45, 1] }],
    bounce: [{ y: 0 }, { y: [0, -10, 0] }],
    shake: [{ x: 0 }, { x: [0, -5, 5, -4, 4, 0] }],
    flip: [{ rotateY: 90 }, { rotateY: 0 }],
    reveal: [
      { height: 0, opacity: 0 },
      { height: 80, opacity: 1 },
    ],
    draw: [{ pathLength: 0 }, { pathLength: 1 }],
    chevron: [{ rotate: 0 }, { rotate: 180 }],
    scale: [{ scale: 1 }, { scale: 1.05 }],
    color: [{ color: "#000000" }, { color: "#a499ff" }],
    stroke: [{ strokeWidth: 1 }, { strokeWidth: 3 }],
    crossfade: [{ opacity: 0 }, { opacity: 1 }],
    layout: { layout: true },
    stagger: { transition: { staggerChildren: 0.08 } },
  };
  const own = (o, k) => Object.hasOwn(o, k);
  function value(key, v) {
    if (!props.includes(key)) fail("UNSUPPORTED");
    if (
      typeof v === "number" &&
      [
        "color",
        "backgroundColor",
        "borderColor",
        "fill",
        "stroke",
        "boxShadow",
        "filter",
        "transformOrigin",
      ].includes(key)
    )
      fail();
    if (typeof v === "number")
      return number(
        v,
        [
          "opacity",
          "width",
          "height",
          "borderRadius",
          "strokeWidth",
          "pathLength",
        ].includes(key)
          ? 0
          : -100000,
        key === "opacity" ? 1 : 100000,
      );
    if (
      [
        "opacity",
        "scale",
        "scaleX",
        "scaleY",
        "pathLength",
        "pathSpacing",
        "pathOffset",
      ].includes(key)
    )
      fail();
    if (
      typeof v !== "string" ||
      v.length > 150 ||
      !/^[\w#%.,() +\-]+$/.test(v) ||
      /url|image|expression|var\(/i.test(v)
    )
      fail();
    return v;
  }
  function ease(e) {
    if (
      typeof e === "string" &&
      ["linear", "easeIn", "easeOut", "easeInOut"].includes(e)
    )
      return;
    if (!Array.isArray(e) || e.length !== 4) fail();
    e.forEach((n, i) => (i % 2 ? number(n, -10, 10) : number(n, 0, 1)));
  }
  function transition(t = {}, count) {
    if (!t || typeof t !== "object" || Array.isArray(t)) fail();
    const ranges = {
      duration: [0, 600],
      delay: [-600, 600],
      repeat: [0, 10000],
      repeatDelay: [0, 600],
      stiffness: [0.01, 10000],
      mass: [0.001, 1000],
      damping: [0, 1000],
      velocity: [],
      restSpeed: [0.0001, 1000],
      restDelta: [0.0001, 1000],
      bounce: [0, 1],
      visualDuration: [0.001, 600],
      power: [0, 100],
      timeConstant: [1, 600000],
      min: [],
      max: [],
      bounceDamping: [0, 1000],
      bounceStiffness: [0, 10000],
      staggerChildren: [0, 600],
      delayChildren: [0, 600],
      staggerDirection: [-1, 1],
    };
    for (const [k, v] of Object.entries(t)) {
      if (own(ranges, k)) number(v, ...ranges[k]);
      else if (k === "type" && ["spring", "tween", "inertia"].includes(v))
        continue;
      else if (k === "repeatType" && ["loop", "reverse", "mirror"].includes(v))
        continue;
      else if (k === "when" && ["beforeChildren", "afterChildren"].includes(v))
        continue;
      else if (k === "ease") {
        if (Array.isArray(v) && typeof v[0] !== "number") {
          if (!v.length || v.length > 63 || (count && v.length !== count - 1))
            fail();
          v.forEach(ease);
        } else ease(v);
      } else if (
        k === "times" &&
        Array.isArray(v) &&
        v.length >= 2 &&
        v.length <= 64 &&
        (!count || v.length === count)
      ) {
        if (
          v[0] !== 0 ||
          v.at(-1) !== 1 ||
          v.some((n, i) => number(n, 0, 1) < v[i - 1])
        )
          fail();
      } else fail();
    }
    if (
      t.min > t.max ||
      (own(t, "repeat") && !Number.isInteger(t.repeat)) ||
      (own(t, "staggerDirection") && Math.abs(t.staggerDirection) !== 1)
    )
      fail();
    return t;
  }
  function target(o) {
    if (
      !o ||
      typeof o !== "object" ||
      Array.isArray(o) ||
      !Object.keys(o).length
    )
      fail();
    for (const [k, v] of Object.entries(o)) {
      if (k === "transition") {
        transition(v);
        continue;
      }
      if (Array.isArray(v)) {
        if (v.length < 2 || v.length > 64) fail();
        v.forEach((x) => value(k, x));
      } else value(k, v);
    }
    return o;
  }
  function map(input, domain, range, clamp = true) {
    number(input);
    if (
      !Array.isArray(domain) ||
      !Array.isArray(range) ||
      domain.length !== range.length ||
      domain.length < 2 ||
      domain.length > 128
    )
      fail();
    const sign = Math.sign(domain[1] - domain[0]);
    if (!sign) fail();
    domain.forEach((d, i) => {
      number(d);
      number(range[i]);
      if (i && sign * (d - domain[i - 1]) <= 0) fail();
    });
    let i = 1;
    while (i < domain.length - 1 && sign * (input - domain[i]) > 0) i++;
    const f = (input - domain[i - 1]) / (domain[i] - domain[i - 1]);
    return (
      range[i - 1] +
      (range[i] - range[i - 1]) * (clamp ? Math.min(1, Math.max(0, f)) : f)
    );
  }
  function schedule(tracks) {
    if (!Array.isArray(tracks) || !tracks.length || tracks.length > 128) fail();
    const map = new Map(),
      active = new Set(),
      out = new Map();
    for (const t of tracks) {
      if (
        !t ||
        typeof t.id !== "string" ||
        !t.id ||
        t.id.length > 100 ||
        map.has(t.id)
      )
        fail();
      map.set(t.id, t);
    }
    function place(id) {
      if (active.has(id) || !map.has(id)) fail("INVALID_DEPENDENCY");
      if (out.has(id)) return out.get(id);
      active.add(id);
      const t = map.get(id);
      const start =
        (t.after === undefined ? 0 : place(t.after).end) +
        number(t.offset ?? 0, -600000, 600000);
      const repeats = number(t.repeat ?? 0, 0, 10000);
      if (!Number.isInteger(repeats)) fail();
      const end =
        start +
        number(t.duration, 0, 600000) * (repeats + 1) +
        number(t.repeatDelay ?? 0, 0, 600000) * repeats;
      const row = { id, start, end };
      active.delete(id);
      out.set(id, row);
      return row;
    }
    return tracks.map((t) => place(t.id));
  }
  // Damped oscillator, authored velocity in units per second. A simulation,
  // never evidence that an installed Motion implementation rendered it.
  function spring(from, to, ms, t = {}) {
    number(from);
    number(to);
    number(ms, 0, 3600000);
    transition(t);
    if (["bounce", "duration", "visualDuration"].some((k) => own(t, k)))
      fail("UNSUPPORTED");
    const s = ms / 1000,
      mass = t.mass ?? 1,
      w = Math.sqrt((t.stiffness ?? 100) / mass),
      a = (t.damping ?? 10) / (2 * mass),
      v = t.velocity ?? 0,
      d = from - to;
    const q = w * w - a * a;
    if (Math.abs(q) < 1e-8)
      return to + Math.exp(-a * s) * (d + (v + a * d) * s);
    if (q > 0) {
      const b = Math.sqrt(q);
      return (
        to +
        Math.exp(-a * s) *
          (d * Math.cos(b * s) + ((v + a * d) * Math.sin(b * s)) / b)
      );
    }
    const b = Math.sqrt(-q),
      c = (v + (a + b) * d) / (2 * b);
    return to + c * Math.exp((-a + b) * s) + (d - c) * Math.exp((-a - b) * s);
  }
  function project(before, after) {
    for (const r of [before, after]) {
      number(r.x);
      number(r.y);
      number(r.width, 0.001);
      number(r.height, 0.001);
    }
    return {
      initial: {
        x: before.x - after.x,
        y: before.y - after.y,
        scaleX: before.width / after.width,
        scaleY: before.height / after.height,
      },
      animate: { x: 0, y: 0, scaleX: 1, scaleY: 1 },
      origin: "top left",
    };
  }
  // Endpoint snapshots must come from the same approved offline context.
  // Match by explicit logical key in a single group, never by DOM order.
  function between(before, after, transitionOptions = {}) {
    for (const field of [
      "session",
      "route",
      "role",
      "data",
      "revision",
      "viewport",
      "group",
    ]) {
      if (
        typeof before[field] !== "string" ||
        !before[field] ||
        before[field] !== after[field]
      )
        fail("STALE_TARGET");
    }
    function nodes(snapshot) {
      if (
        snapshot.verified !== true ||
        !Array.isArray(snapshot.nodes) ||
        snapshot.nodes.length > 128
      )
        fail("UNVERIFIED");
      const items = new Map();
      for (const entry of snapshot.nodes) {
        if (
          typeof entry.key !== "string" ||
          !entry.key ||
          items.has(entry.key) ||
          entry.transient ||
          entry.transformed
        )
          fail("AMBIGUOUS_SOURCE");
        items.set(entry.key, entry);
      }
      return items;
    }
    const first = nodes(before),
      last = nodes(after);
    const effects = [];
    for (const [key, value] of last) {
      if (!first.has(key)) {
        effects.push({
          key,
          kind: "enter",
          simulation: simulate(
            { opacity: 0 },
            { opacity: 1 },
            transitionOptions,
          ),
        });
        continue;
      }
      const delta = project(first.get(key), value);
      const simulation = simulate(
        delta.initial,
        delta.animate,
        transitionOptions,
      );
      for (const frame of simulation.frames)
        frame.transformOrigin = delta.origin;
      effects.push({ key, kind: "layout", simulation });
    }
    for (const key of first.keys())
      if (!last.has(key))
        effects.push({
          key,
          kind: "exit",
          requiresRetainedTarget: true,
          simulation: simulate(
            { opacity: 1 },
            { opacity: 0 },
            transitionOptions,
          ),
        });
    return effects;
  }
  function sequence(definitions) {
    if (!Array.isArray(definitions) || definitions.length > 128) fail();
    const effects = definitions.map((row) =>
      simulate(row.from, row.to, row.transition),
    );
    const positions = schedule(
      definitions.map(({ id, offset = 0, after }, i) => ({
        id,
        after,
        offset: number(offset, -600000, 600000) + effects[i].offsetMs,
        duration: effects[i].durationMs,
      })),
    );
    return positions.map(({ id, start, end }, i) => {
      if (start < 0 || end > 600000) fail("UNSUPPORTED");
      return { id, start, end, simulation: { ...effects[i], offsetMs: start } };
    });
  }
  function keyframes(frames, times, edit) {
    if (
      !Array.isArray(frames) ||
      !Array.isArray(times) ||
      frames.length !== times.length ||
      !Number.isInteger(edit.index) ||
      edit.index < 0 ||
      edit.index >= frames.length
    )
      fail();
    const f = frames.slice(),
      t = times.slice(),
      i = edit.index;
    if (edit.action === "insert") {
      f.splice(i, 0, edit.value);
      t.splice(i, 0, edit.time);
    } else if (edit.action === "remove") {
      f.splice(i, 1);
      t.splice(i, 1);
    } else if (edit.action === "move") {
      t[i] = edit.time;
      if (edit.value !== undefined) f[i] = edit.value;
    } else fail();
    target({ [edit.channel]: f });
    transition({ times: t }, f.length);
    return { frames: f, times: t };
  }
  // Motion uses seconds. All transport clocks use milliseconds.
  function simulate(from, to, options = {}) {
    target(from);
    target(to);
    const t = transition(to.transition ?? options);
    if (
      t.type === "inertia" ||
      t.repeat ||
      t.delay < 0 ||
      (Array.isArray(t.ease) && typeof t.ease[0] !== "number")
    )
      fail("UNSUPPORTED");
    const springMode = t.type === "spring";
    const durationMs = springMode ? 1500 : 1000 * (t.duration ?? 0.3);
    const keys = Object.keys(to).filter((k) => k !== "transition");
    if (!keys.length || durationMs <= 0) fail();
    const arrays = keys.filter((k) => Array.isArray(to[k]));
    const count = springMode ? 91 : arrays.length ? to[arrays[0]].length : 2;
    if (
      (springMode && arrays.length) ||
      arrays.some((k) => to[k].length !== count) ||
      (t.times && t.times.length !== count)
    )
      fail();
    const transforms = [
      "x",
      "y",
      "z",
      "scale",
      "scaleX",
      "scaleY",
      "rotate",
      "rotateX",
      "rotateY",
      "rotateZ",
      "skewX",
      "skewY",
    ];
    const frames = Array.from({ length: count }, (_, i) => {
      const frame = { offset: t.times?.[i] ?? i / (count - 1) };
      const val = (k) => {
        const a =
          from[k] ??
          (k.startsWith("scale") ? 1 : transforms.includes(k) ? 0 : undefined);
        const b = to[k];
        if (Array.isArray(b)) return b[i];
        if (a === undefined) fail("MISSING_BASELINE");
        if (springMode) return spring(a, b, frame.offset * durationMs, t);
        if (i === 0) return a;
        if (i === count - 1) return b;
        if (typeof a !== "number" || typeof b !== "number") fail("UNSUPPORTED");
        return a + (b - a) * frame.offset;
      };
      const parts = [];
      for (const k of transforms)
        if (own(to, k)) {
          const v = val(k),
            translate = ["x", "y", "z"].includes(k);
          const fn = translate ? "translate" + k.toUpperCase() : k;
          const unit =
            typeof v !== "number" || k.startsWith("scale")
              ? ""
              : translate
                ? "px"
                : "deg";
          parts.push(fn + "(" + v + unit + ")");
        }
      if (parts.length) frame.transform = parts.join(" ");
      for (const k of keys)
        if (!transforms.includes(k)) {
          const v = val(k);
          if (k.startsWith("path")) fail("UNSUPPORTED");
          frame[k] =
            typeof v === "number" &&
            ["width", "height", "borderRadius"].includes(k)
              ? v + "px"
              : v;
        }
      return frame;
    });
    const easing = Array.isArray(t.ease)
      ? "cubic-bezier(" + t.ease.join(",") + ")"
      : ({ easeIn: "ease-in", easeOut: "ease-out", easeInOut: "ease-in-out" }[
          t.ease
        ] ?? "linear");
    return {
      frames,
      durationMs,
      offsetMs: (t.delay ?? 0) * 1000,
      easing: springMode ? "linear" : easing,
      durationKind:
        springMode || t.duration === undefined ? "estimate" : "exact",
    };
  }
  return {
    simulate,
    sequence,
    between,
    props,
    gestures,
    recipes,
    value,
    target,
    transition,
    map,
    schedule,
    spring,
    project,
    keyframes,
  };
}

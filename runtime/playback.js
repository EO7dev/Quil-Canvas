// Providers are reviewed development code in the guest, never MCP-supplied functions.
function createPlayback(changed) {
  let active = null,
    blocked = false,
    paused = [],
    pending = false;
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
    const old = active;
    if (!old) return !blocked;
    active = null;
    old.controller.abort();
    try {
      const result = old.provider.restore(old.snapshot);
      if (result !== true) {
        blocked = true;
        Promise.resolve(result).catch(() => {});
      }
      if (fingerprint() !== old.before) blocked = true;
    } catch {
      blocked = true;
    }
    changed();
    return !blocked;
  }
  function status() {
    if (blocked) return "reset failed";
    if (!active) return null;
    return pending
      ? "activating"
      : evidence(active.item)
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
      return reset() ? { value: "restored" } : { error: "RESET_FAILED" };
    }
    if (blocked) return { error: "RESET_FAILED" };
    if (pending) return { error: "BUSY" };
    if (
      !s ||
      s.stale ||
      s.route !==
        location.pathname +
          (location.hash.startsWith("#/") ? location.hash.split("?")[0] : "")
    )
      return { error: "WRONG_ROUTE" };
    if (m.action === "verify_scenario")
      return active?.item.version === s.version && evidence(s)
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
      const end = performance.now() + 650;
      let consecutive = 0;
      while (
        active === record &&
        performance.now() < end &&
        record.url === location.href
      ) {
        await new Promise((r) => setTimeout(r, 20));
        if (active !== record || location.href !== record.url) break;
        consecutive = evidence(s) ? consecutive + 1 : 0;
        if (consecutive >= 2 && performance.now() < end)
          return { value: "verified" };
      }
    } catch {
      /* A provider fault never proves activation. */
    } finally {
      pending = false;
    }
    if (record && active === record && !reset())
      return { error: "RESET_FAILED" };
    return { error: blocked ? "RESET_FAILED" : "UNVERIFIED" };
  }
  return {
    run,
    reset,
    resume,
    status,
    id: () => active?.item.id,
    reconcile(items) {
      if (
        active &&
        !items.some((r) => !r.stale && r.version === active.item.version)
      )
        reset();
    },
  };
}

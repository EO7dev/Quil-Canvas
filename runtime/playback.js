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
          const deadline = performance.now() + 240;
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
      const end = performance.now() + 650;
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

// Build a visual copy from data, never clone a live subtree or its event handlers.
// Keep the snapshots private to the guest. No selectors or markup cross the port.
function createScenes() {
  let recorded,
    serial = 0;
  const viewport = () =>
    [
      location.href,
      innerWidth,
      innerHeight,
      scrollX,
      scrollY,
      devicePixelRatio,
      matchMedia("(prefers-color-scheme: dark)").matches,
    ].join("|");
  const styles =
    "display flex-direction justify-content align-items flex-wrap gap padding margin color background-color border-radius border-width border-style border-color font-size font-weight font-family font-style line-height letter-spacing text-align white-space overflow opacity fill stroke stroke-width stroke-linejoin stroke-linecap transform-origin".split(
      " ",
    );
  const shapes = new Set(
    "svg g path rect circle ellipse line polygon polyline".split(" "),
  );
  const attrs =
    "d viewBox points x y width height cx cy r rx ry x1 y1 x2 y2".split(" ");
  const forbidden =
    "script,style,iframe,video,audio,canvas,img,object,embed,input,textarea,select,[contenteditable],[data-quil-private]";
  const reject = () => {
    throw Object.assign(Error("UNSUPPORTED"), { code: "UNSUPPORTED" });
  };
  function capture(el, budget = { nodes: 160, text: 8192 }) {
    if (!el?.isConnected || el.closest(forbidden)) reject();
    const rect = el.getBoundingClientRect();
    if (
      !rect.width ||
      !rect.height ||
      rect.width > 16384 ||
      rect.height > 16384
    )
      reject();
    function visit(node) {
      if (--budget.nodes < 0) reject();
      if (node.nodeType === 3) {
        budget.text -= node.data.length;
        if (budget.text < 0) reject();
        return node.data;
      }
      if (node.nodeType !== 1 || node.matches(forbidden)) return null;
      const css = getComputedStyle(node);
      if (css.display === "none" || css.visibility === "hidden") return null;
      const svg = node.namespaceURI === "http://www.w3.org/2000/svg";
      if (svg && !shapes.has(node.localName)) return null;
      const data = {
        tag: svg ? node.localName : "div",
        svg,
        styles: [],
        attrs: [],
        children: [],
      };
      for (const prop of styles) {
        const v = css.getPropertyValue(prop);
        if (v && v.length <= 240 && !/url\(|var\(|image\(|[\\{};]/i.test(v))
          data.styles.push([prop, v]);
      }
      if (svg)
        for (const k of attrs) {
          const v = node.getAttribute(k);
          if (v && v.length < 8192 && /^[a-z0-9, .+%-]+$/i.test(v))
            data.attrs.push([k, v]);
        }
      for (const child of node.childNodes) {
        const item = visit(child);
        if (item !== null) data.children.push(item);
      }
      return data;
    }
    const tree = visit(el);
    if (!tree) reject();
    return {
      tree,
      x: rect.x,
      y: rect.y,
      width: rect.width,
      height: rect.height,
      context: viewport(),
    };
  }
  function mount() {
    const host = document.createElement("div");
    host.inert = true;
    host.setAttribute("aria-hidden", "true");
    host.style.cssText =
      "all:initial!important;position:fixed!important;inset:0!important;pointer-events:none!important;z-index:2147483647!important;contain:strict!important";
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-same-origin");
    frame.tabIndex = -1;
    frame.style.cssText =
      "display:block;width:100%;height:100%;border:0;pointer-events:none";
    host.attachShadow({ mode: "closed" }).append(frame);
    document.documentElement.append(host);
    const doc = frame.contentDocument;
    if (!doc?.body) {
      host.remove();
      reject();
    }
    function draw(item) {
      if (typeof item === "string") return doc.createTextNode(item);
      const el = item.svg
        ? doc.createElementNS("http://www.w3.org/2000/svg", item.tag)
        : doc.createElement("div");
      for (const [k, v] of item.attrs) el.setAttribute(k, v);
      for (const [k, v] of item.styles) el.style.setProperty(k, v);
      for (const child of item.children) el.append(draw(child));
      return el;
    }
    const context = viewport();
    return {
      close: () => host.remove(),
      valid: () => host.isConnected && context === viewport(),
      add(snapshot) {
        if (snapshot.context !== context) reject();
        const el = draw(snapshot.tree);
        Object.assign(el.style, {
          position: "absolute",
          margin: "0",
          boxSizing: "border-box",
          left: snapshot.x + "px",
          top: snapshot.y + "px",
          width: snapshot.width + "px",
          height: snapshot.height + "px",
        });
        doc.body.append(el);
        return el;
      },
    };
  }
  function endpoint() {
    const out = new Map(),
      seen = new Set(),
      budget = { nodes: 512, text: 24000 };
    const candidates = document.querySelectorAll(
      "[data-quil-key],[data-quil-evidence],[data-quil-site]",
    );
    if (candidates.length > 512) reject();
    for (const el of candidates) {
      if (
        el.closest(forbidden) ||
        el.querySelector(
          "[data-quil-key],[data-quil-evidence],[data-quil-site]",
        ) ||
        !el.getClientRects().length
      )
        continue;
      const r = el.getBoundingClientRect();
      if (
        r.bottom <= 0 ||
        r.right <= 0 ||
        r.top >= innerHeight ||
        r.left >= innerWidth ||
        !r.width ||
        !r.height
      )
        continue;
      const k = ["data-quil-key", "data-quil-site", "data-quil-evidence"].find(
        (a) => el.getAttribute(a),
      );
      if (!k) continue;
      const key = k + ":" + el.getAttribute(k);
      if (seen.has(key)) {
        out.delete(key);
        continue;
      }
      seen.add(key);
      if (
        el
          .getAnimations({ subtree: true })
          .some((a) => a.playState === "running")
      )
        continue;
      out.set(key, capture(el, budget));
    }
    return out;
  }
  function clear() {
    serial++;
    recorded = undefined;
  }
  function begin() {
    clear();
    try {
      return { before: endpoint(), context: viewport(), serial };
    } catch {
      return null;
    }
  }
  function finish(start, activation) {
    if (
      !start ||
      start.serial !== serial ||
      start.context !== viewport() ||
      !activation
    )
      return;
    try {
      const after = endpoint(),
        tracks = [];
      for (const key of new Set([...start.before.keys(), ...after.keys()])) {
        const a = start.before.get(key),
          b = after.get(key);
        const add = (snapshot, kind, frames) =>
          tracks.push({
            snapshot,
            kind,
            frames,
            durationMs: 300,
            easing: "ease-in-out",
          });
        if (a && b && JSON.stringify(a) === JSON.stringify(b)) continue;
        if (a && b && JSON.stringify(a.tree) === JSON.stringify(b.tree)) {
          const transform =
            "translate(" +
            (a.x - b.x) +
            "px," +
            (a.y - b.y) +
            "px) scale(" +
            a.width / b.width +
            "," +
            a.height / b.height +
            ")";
          add(b, "layout", [
            { transform, transformOrigin: "top left" },
            { transform: "none", transformOrigin: "top left" },
          ]);
        } else {
          if (a) add(a, "exit", [{ opacity: 1 }, { opacity: 0 }]);
          if (b) add(b, "enter", [{ opacity: 0 }, { opacity: 1 }]);
        }
      }
      if (tracks.length && tracks.length <= 32)
        recorded = { activation, tracks, context: start.context };
    } catch {
      clear();
    }
  }
  function tracks(activation) {
    return recorded &&
      activation === recorded.activation &&
      recorded.context === viewport()
      ? recorded.tracks
      : null;
  }
  return { mount, capture, clear, begin, finish, tracks };
}

import type { Point } from "../../../contracts/Quil-Engine-Contract";

export interface SheetInput {
  file: string;
  viteId: string;
  text: string;
}
export interface Match {
  selector: string;
  ids: string[];
}
export interface RuleEvidence {
  layer: string | null;
  active: boolean;
  matches: Match[];
  accepted: string[];
  important: string[];
}
export interface Evidence {
  instance: string;
  site: string | null;
  classes: string | null;
  tag: string;
  parent: string | null;
  bounds: { x: number; y: number; width: number; height: number };
  computed: Record<string, string>;
  text: string | null;
  literal: boolean;
  viewport: string;
  repeated: string[];
  sheets: { file: string; rules: RuleEvidence[] }[];
  blocked: "UNSUPPORTED" | "AMBIGUOUS_SOURCE" | null;
  parents: Record<string, string>;
  overrides: Record<string, string[]>;
  animated: Record<string, string[]>;
  layers: string[];
  opaque: Record<string, string[]>;
  contexts?: Record<
    string,
    {
      root: boolean;
      domId: string;
      classes: string;
      theme: string | null;
      tokens: Record<string, string>;
    }
  >;
  registered?: string[];
  generated?: {
    library: string;
    version: string | null;
    cache: string | null;
    sheet: string;
    order: number;
    min: number;
    active: boolean;
    selector: string;
    value: string;
    important: boolean;
    consumers: { id: string; site: string | null }[];
  }[];
  calls?: Record<string, string>;
  containers?: number[][];
  route?: string;
  sheetCount?: number;
  chromium?: import("./chromium.ts").ChromiumEvidence;
}

// Serialized into a trusted Vite page by Playwright. The handle lives in the
// host. No globals, DOM changes, HTTP endpoints or privileged callbacks.
export function openProbe({
  origin,
  nonce,
  styles,
  traceStyles,
  cssInJs,
  live,
}: {
  origin: string;
  nonce: string;
  live?: {
    textOnly: boolean;
    mirrors?: Map<string, { text: string; expected: string[] }>;
    node: Element;
    identify: (node: Element) => string;
  };
  styles: SheetInput[];
  traceStyles?: boolean;
  cssInJs?: boolean;
}) {
  if (
    location.origin !== origin ||
    (!live &&
      document
        .querySelector('meta[name="quil-session"]')
        ?.getAttribute("content") !== nonce)
  )
    return null;
  const ids = new WeakMap<Element, string>();
  const reverse = new Map<string, WeakRef<Element>>();
  // Browser-maintained live collections include synchronous DOM mutations
  // even before observer callbacks. Snapshot membership for each pass.
  const elements = document.getElementsByTagName("*");
  function identify(el: Element) {
    if (live) return live.identify(el);
    let id = ids.get(el);
    if (!id) {
      id = crypto.randomUUID();
      ids.set(el, id);
    }
    if (!reverse.has(id)) {
      if (reverse.size >= 16384) reverse.delete(reverse.keys().next().value!);
      reverse.set(id, new WeakRef(el));
    }
    return id;
  }
  const tokens = traceStyles
    ? [
        ...new Set(
          styles.flatMap((s) => s.text.match(/--[a-zA-Z_][\w-]*/g) ?? []),
        ),
      ]
    : [];
  if (cssInJs) tokens.push("--local", "--page");
  const marker = "data-quil-site";
  // Only private, stable element IDs can be reused. Live Studio IDs also
  // encode a logical React key and must always pass through live.identify.
  type Structure = { parents: Evidence["parents"]; calls: Evidence["calls"] };
  let structure: Structure | undefined;
  const observer =
    live || traceStyles || typeof MutationObserver === "undefined"
      ? undefined
      : new MutationObserver((_, active) => {
          structure = undefined;
          active.disconnect();
        });
  const expected = new Map(
    styles.map((s) => {
      const mirrors = live?.mirrors;
      const prior = mirrors?.get(s.file);
      if (prior?.text === s.text) return [s.file, prior.expected];
      const mirror = new CSSStyleSheet();
      mirror.replaceSync(s.text);
      const expected = Array.from(mirror.cssRules, (r) => r.cssText);
      // Reuse the authored mirror only. The active CSSOM is compared below
      // on every capture, even when the text node has not changed.
      if (mirrors && s.text.length <= 128000 && expected.length <= 4096) {
        if (mirrors.size >= 8) mirrors.delete(mirrors.keys().next().value!);
        mirrors.set(s.file, { text: s.text, expected });
      }
      return [s.file, expected];
    }),
  );
  // Keep the association private to this document, even after a React remount.
  function locate(instance: string) {
    if (live) return identify(live.node) === instance ? live.node : undefined;
    const hit = reverse.get(instance)?.deref();
    if (hit && hit.getRootNode() === document && ids.get(hit) === instance)
      return hit;
    reverse.delete(instance);
    for (const el of elements) {
      if (ids.get(el) === instance) {
        identify(el);
        return el;
      }
    }
    return undefined;
  }
  function capture(
    input: { point: Point } | { instance: string },
  ): Evidence | null {
    const el =
      "point" in input
        ? document.elementFromPoint(input.point.x, input.point.y)
        : locate(input.instance);
    if (!el) return null;
    const site = el.getAttribute(marker);
    const css = getComputedStyle(el);
    const rect = el.getBoundingClientRect();

    const data: Evidence = {
      instance: identify(el),
      route: location.href,
      site,
      classes: el.getAttribute("class"),
      tag: el.localName,
      parent: el.parentElement ? identify(el.parentElement) : null,
      text: el.textContent,
      literal:
        el.childNodes.length === 1 &&
        el.firstChild?.nodeType === Node.TEXT_NODE,
      bounds: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      computed: Object.fromEntries(
        ["width", "height", "border-radius", "padding", "justify-self"].map(
          (k) => [k, css.getPropertyValue(k)],
        ),
      ),
      viewport: JSON.stringify([innerWidth, innerHeight, devicePixelRatio]),
      repeated: site
        ? Array.from(document.querySelectorAll("[data-quil-site]"))
            .filter((n) => n.getAttribute(marker) === site)
            .map(identify)
        : [],
      sheets: [],
      blocked: null,
      parents: {},
      overrides: {},
      animated: {},
      layers: [],
      opaque: {},
    };
    if (live?.textOnly) return data;
    if (traceStyles) {
      data.sheetCount =
        document.styleSheets.length + document.adoptedStyleSheets.length;

      data.containers = [];
      for (let parent = el.parentElement; parent; parent = parent.parentElement)
        data.containers.push([parent.clientWidth, parent.clientHeight]);
    }
    // A capture is synchronous. Never carry these results into another
    // frame: :hover, CSSOM and media changes may emit no DOM mutations.
    const queries = new Map<string, NodeListOf<Element>>();
    let retained = 0;
    function matching(selector: string) {
      const prior = queries.get(selector);
      if (prior) return prior;
      const nodes = document.querySelectorAll(selector);
      if (queries.size < 512 && retained + nodes.length <= 16384) {
        queries.set(selector, nodes);
        retained += nodes.length;
      }
      return nodes;
    }
    if (observer?.takeRecords().length) structure = undefined;
    if (structure) {
      data.parents = { ...structure.parents };
      if (structure.calls) data.calls = { ...structure.calls };
    }
    const reuse = !!structure;
    const nodes = reuse
      ? document.querySelectorAll("[style]")
      : Array.from(elements);
    for (const node of nodes) {
      const id = identify(node);
      const call = !reuse && node.getAttribute("data-quil-call");
      if (call) (data.calls ??= {})[id] = call;
      if (traceStyles) {
        const computed = getComputedStyle(node);
        (data.contexts ??= {})[id] = {
          root: node === document.documentElement,
          domId: node.id,
          classes: node.getAttribute("class") ?? "",
          theme: node.getAttribute("data-theme"),
          tokens: Object.fromEntries(
            tokens.map((name) => [
              name,
              computed.getPropertyValue(name).trim(),
            ]),
          ),
        };
      }
      if (!reuse && node.parentElement)
        data.parents[id] = identify(node.parentElement);
      if (node.hasAttribute("style") && "style" in node)
        data.overrides[id] = Array.from((node as HTMLElement).style);
    }
    if (!reuse && observer && nodes.length <= 16384) {
      structure = {
        parents: { ...data.parents },
        calls: data.calls && { ...data.calls },
      };
      observer.observe(document, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["data-quil-call"],
      });
    }
    for (const animation of document.getAnimations()) {
      const effect = animation.effect;
      if (!(effect instanceof KeyframeEffect) || !effect.target) continue;
      const names = new Set(
        effect
          .getKeyframes()
          .flatMap((frame) => Object.keys(frame))
          .filter(
            (key) =>
              !["offset", "computedOffset", "easing", "composite"].includes(
                key,
              ),
          )
          .map((key) => key.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())),
      );
      const properties = (data.animated[identify(effect.target)] ??= []);
      properties.push(...(names.size ? names : ["all"]));
    }
    // Track third-party declarations per matched node. A sheet we cannot
    // read at all still prevents a proof through this fallback.
    function registerLayer(name: string) {
      if (!/^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(name)) data.blocked = "UNSUPPORTED";
      if (!data.layers.includes(name)) data.layers.push(name);
    }
    let order = 0;
    try {
      for (const sheet of [
        ...document.styleSheets,
        ...document.adoptedStyleSheets,
      ]) {
        if (
          sheet.disabled ||
          (sheet.media.mediaText && !matchMedia(sheet.media.mediaText).matches)
        )
          continue;
        const owner = sheet.ownerNode;
        order++;
        const source = styles.find((s) =>
          owner instanceof HTMLStyleElement
            ? owner.getAttribute("data-vite-dev-id") === s.viteId
            : sheet.href === new URL("/" + s.file, location.origin).href,
        );
        const rules = Array.from(sheet.cssRules);
        if (
          source &&
          JSON.stringify(rules.map((r) => r.cssText)) !==
            JSON.stringify(expected.get(source.file))
        ) {
          data.blocked = "AMBIGUOUS_SOURCE";
          break;
        }
        const entries: RuleEvidence[] = [];
        function visit(
          rule: CSSRule,
          active: boolean,
          layer: string | null = null,
          min = 0,
        ) {
          if (traceStyles && rule instanceof CSSPropertyRule) {
            (data.registered ??= []).push(rule.name);
          } else if (rule instanceof CSSMediaRule) {
            const enabled = active && matchMedia(rule.conditionText).matches;
            const threshold = /^\(min-width: (\d+)px\)$/.exec(
              rule.conditionText,
            );
            for (const child of rule.cssRules)
              visit(
                child,
                enabled,
                layer,
                threshold && !min ? Number(threshold[1]) : -1,
              );
          } else if (rule instanceof CSSLayerStatementRule && layer === null) {
            if (active) for (const name of rule.nameList) registerLayer(name);
          } else if (rule instanceof CSSLayerBlockRule && layer === null) {
            if (active) registerLayer(rule.name);
            for (const child of rule.cssRules) visit(child, active, rule.name);
          } else if (rule instanceof CSSStyleRule && !rule.cssRules.length) {
            if (
              cssInJs &&
              el?.matches(rule.selectorText) &&
              Array.from(rule.style).some((p) =>
                ["all", "inline-size", "block-size", "width"].includes(p),
              )
            ) {
              const cache =
                owner instanceof Element
                  ? owner.getAttribute("data-emotion")
                  : null;
              const styled =
                owner instanceof Element
                  ? owner.getAttribute("data-styled")
                  : null;
              (data.generated ??= []).push({
                library: cache
                  ? "@emotion/styled"
                  : styled === "active"
                    ? "styled-components"
                    : "unknown",
                version:
                  owner instanceof Element
                    ? owner.getAttribute("data-styled-version")
                    : null,
                cache: cache ?? styled,
                sheet: owner instanceof Element ? identify(owner) : "",
                order,
                min: layer || sheet.media.mediaText ? -1 : min,
                active,
                selector: rule.selectorText,
                value: rule.style.getPropertyValue("width"),
                important: !!rule.style.getPropertyPriority("width"),
                consumers: Array.from(matching(rule.selectorText), (node) => ({
                  id: node.id,
                  site: node.getAttribute(marker),
                })),
              });
            }
            if (!source) {
              if (active)
                for (const node of matching(rule.selectorText)) {
                  (data.opaque[identify(node)] ??= []).push(
                    ...Array.from(rule.style),
                  );
                }
              return;
            }
            const matches = active
              ? rule.selectorText.split(",").map((selector) => ({
                  selector: selector.trim(),
                  ids: Array.from(matching(selector)).map(identify),
                }))
              : [];
            const accepted = [
              ...tokens,
              "width",
              "height",
              "border-radius",
              "padding",
              "justify-self",
            ].filter((k) => rule.style.getPropertyValue(k) !== "");
            entries.push({
              layer,
              active,
              matches,
              accepted,
              important: accepted.filter(
                (k) => rule.style.getPropertyPriority(k) === "important",
              ),
            });
          } else if (
            !source &&
            (rule instanceof CSSKeyframesRule ||
              rule instanceof CSSFontFaceRule)
          ) {
            // These are not selectors. Active animations are checked above.
            return;
          } else data.blocked = "UNSUPPORTED";
        }
        for (const rule of rules) visit(rule, true);
        if (source) data.sheets.push({ file: source.file, rules: entries });
      }
    } catch {
      data.blocked = "UNSUPPORTED";
    }
    return data;
  }
  return Object.assign(capture, { locate });
}

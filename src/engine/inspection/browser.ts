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
  active: boolean;
  matches: Match[];
  accepted: string[];
  important: string[];
}
export interface Evidence {
  instance: string;
  site: string | null;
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
  animated: string[];
}

// Serialized into a trusted Vite page by Playwright. The handle lives in the
// host. No globals, DOM changes, HTTP endpoints or privileged callbacks.
export function openProbe({
  origin,
  nonce,
  styles,
}: {
  origin: string;
  nonce: string;
  styles: SheetInput[];
}) {
  if (
    location.origin !== origin ||
    document
      .querySelector('meta[name="quil-session"]')
      ?.getAttribute("content") !== nonce
  )
    return null;
  const ids = new WeakMap<Element, string>();
  function identify(el: Element) {
    if (!ids.has(el)) ids.set(el, crypto.randomUUID());
    return ids.get(el)!;
  }
  const marker = "data-quil-site";
  const expected = new Map(
    styles.map((s) => {
      const mirror = new CSSStyleSheet();
      mirror.replaceSync(s.text);
      return [s.file, Array.from(mirror.cssRules, (r) => r.cssText)];
    }),
  );
  return (input: { point: Point } | { instance: string }): Evidence | null => {
    const el =
      "point" in input
        ? document.elementFromPoint(input.point.x, input.point.y)
        : Array.from(document.querySelectorAll("*")).find(
            (node) => ids.get(node) === input.instance,
          );
    if (!el) return null;
    const site = el.getAttribute(marker);
    const css = getComputedStyle(el);
    const rect = el.getBoundingClientRect();

    const data: Evidence = {
      instance: identify(el),
      site,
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
      animated: [],
    };
    for (const node of document.querySelectorAll("*")) {
      const id = identify(node);
      if (node.parentElement) data.parents[id] = identify(node.parentElement);
      if (node.hasAttribute("style") && "style" in node)
        data.overrides[id] = Array.from((node as HTMLElement).style);
    }
    for (const animation of document.getAnimations()) {
      const target = (animation.effect as KeyframeEffect)?.target;
      if (target) data.animated.push(identify(target));
    }
    // Refuse the CSS mapping if even one active sheet cannot be accounted for.
    if (document.adoptedStyleSheets.length) data.blocked = "UNSUPPORTED";
    try {
      for (const sheet of document.styleSheets) {
        if (
          sheet.disabled ||
          (sheet.media.mediaText && !matchMedia(sheet.media.mediaText).matches)
        )
          continue;
        const owner = sheet.ownerNode;
        const source = styles.find((s) =>
          owner instanceof HTMLStyleElement
            ? owner.getAttribute("data-vite-dev-id") === s.viteId
            : sheet.href === new URL("/" + s.file, location.origin).href,
        );
        if (!source) {
          data.blocked = "UNSUPPORTED";
          break;
        }
        const rules = Array.from(sheet.cssRules);
        if (
          JSON.stringify(rules.map((r) => r.cssText)) !==
          JSON.stringify(expected.get(source.file))
        ) {
          data.blocked = "AMBIGUOUS_SOURCE";
          break;
        }
        const entries: RuleEvidence[] = [];
        function visit(rule: CSSRule, active: boolean) {
          if (rule instanceof CSSMediaRule) {
            const enabled = active && matchMedia(rule.conditionText).matches;
            for (const child of rule.cssRules) visit(child, enabled);
          } else if (rule instanceof CSSStyleRule && !rule.cssRules.length) {
            const matches = active
              ? rule.selectorText.split(",").map((selector) => ({
                  selector: selector.trim(),
                  ids: Array.from(document.querySelectorAll(selector)).map(
                    identify,
                  ),
                }))
              : [];
            const accepted = [
              "width",
              "height",
              "border-radius",
              "padding",
              "justify-self",
            ].filter((k) => rule.style.getPropertyValue(k) !== "");
            entries.push({
              active,
              matches,
              accepted,
              important: accepted.filter(
                (k) => rule.style.getPropertyPriority(k) === "important",
              ),
            });
          } else data.blocked = "UNSUPPORTED";
        }
        for (const rule of rules) visit(rule, true);
        data.sheets.push({ file: source.file, rules: entries });
      }
    } catch {
      data.blocked = "UNSUPPORTED";
    }
    return data;
  };
}

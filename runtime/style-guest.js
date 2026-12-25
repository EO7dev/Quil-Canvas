// Only match simple class rules in the current document. Any competing
// origin outside this small profile prevents a compiled-source decision.
function compiledWidth(node) {
  try {
    if (
      node.style.width ||
      node.style.inlineSize ||
      node.style.all ||
      document.adoptedStyleSheets.length
    )
      return null;
    const modules = [...(previewDriver.modules() ?? [])],
      hits = [];
    let unknown = false;
    for (const sheet of document.styleSheets) {
      if (sheet.disabled || sheet.media.mediaText) continue;
      const owner = sheet.ownerNode;
      const record = modules.find(([, m]) => m.style === owner);
      const library = owner?.hasAttribute("data-emotion")
        ? "emotion"
        : owner?.hasAttribute("data-styled")
          ? "styled"
          : null;
      function visit(rules, media = [], parent = null, layer = "") {
        for (const rule of rules) {
          if (rule instanceof CSSMediaRule) {
            if (matchMedia(rule.conditionText).matches)
              visit(
                rule.cssRules,
                [...media, rule.conditionText],
                parent,
                layer,
              );
          } else if (rule instanceof CSSLayerBlockRule)
            visit(rule.cssRules, media, parent, rule.name);
          else if (
            rule instanceof CSSStyleRule ||
            (typeof CSSNestedDeclarations !== "undefined" &&
              rule instanceof CSSNestedDeclarations)
          ) {
            const authored=authoredInteractionSelector(rule);
            const selector=authored==="&"||!authored?parent:authored;
            if (!selector || !node.matches(selector)) continue;
            const style = rule.style;
            if (style.all || style.inlineSize) unknown = true;
            if (style.width) {
              const name = [...node.classList].find(
                (c) => "." + CSS.escape(c) === selector,
              );
              if (
                !name ||
                style.getPropertyPriority("width") ||
                (!record && !library)
              ) {
                unknown = true;
                continue;
              }
              const utility =
                /^(?:(?:sm|md|lg|xl|2xl):)?w-(?:\d+|\[\d+px\]|\[\d+(?:\.\d+)?%\]|full|auto|fit)$/.test(name);
              if (record && record[1].text !== owner.textContent)
                unknown = true;
              hits.push({
                kind: library ?? (utility ? "utility" : "sheet"),
                name,
                media,
                layer,
                value: style.width,
                file: record?.[0] ?? null,
                revision: record?.[1].revision ?? null,
                affected: document.querySelectorAll(selector).length,
              });
            }
            if (rule.cssRules?.length)
              visit(rule.cssRules, media, selector, layer);
          } else if (
            rule instanceof CSSSupportsRule ||
            (rule.cssRules && !(rule instanceof CSSKeyframesRule))
          )
            unknown = true;
        }
      }
      visit(sheet.cssRules);
    }
    if (unknown || !hits.length) return null;
    const last = hits.at(-1);
    if (
      hits.length > 1 &&
      !hits.every(
        (r) =>
          r.kind === "utility" &&
          r.file === last.file &&
          r.layer === last.layer,
      )
    )
      return null;
    if (
      last.kind === "sheet" &&
      !modules.find(([id]) => id === last.file)?.[1].moduleCss
    )
      return null;
    return last;
  } catch {
    return null;
  }
}

// Identify a mounted local class even when the requested property is absent.
// Inactive breakpoints and pseudo-classes can still be shadowed by an inline edit.
function visualStyles(node, property, modules) {
  let sheet = null,
    conflict = false;
  const aliases = {
    width: ["inline-size", "block-size"],
    height: ["inline-size", "block-size"],
    padding: ["padding-"],
    "border-radius": [
      "border-top-",
      "border-bottom-",
      "border-start-",
      "border-end-",
    ],
  };
  const related = (k) =>
    k === "all" ||
    k === property ||
    (appearance.isAppearance(property)&&appearance.related(property,k)) ||
    (liveSpacingProperties.includes(property)&&(gapProperty(property)?gapProperty(k):k==="padding"||k.startsWith("padding-"))) ||
    aliases[property]?.some(
      (a) =>
        k.startsWith(a) &&
        (property !== "border-radius" || k.endsWith("radius")),
    );
  const inline = [...node.style].some(related);
  try {
    if (document.adoptedStyleSheets.length) conflict = true;
    for (const css of document.styleSheets) {
      if (css.disabled) continue;
      const ownerRecord = modules.find(
        ([, m]) => m.moduleCss && m.style === css.ownerNode,
      );
      function visit(rules, nested = false) {
        for (const rule of rules) {
          if (rule instanceof CSSImportRule) conflict = true;
          if (rule instanceof CSSStyleRule) {
            const selector = authoredInteractionSelector(rule);
            const simple = [...node.classList].some(
              (c) => "." + CSS.escape(c) === selector,
            );
            const matches =
              simple ||
              node.matches(
                selector.replace(
                  /:(hover|active|focus-visible|focus-within|focus|disabled|enabled|checked|invalid|valid)\b/g,
                  "",
                ),
              );
            if (!matches) continue;
            const record = ownerRecord ?? previewDriver.ruleOwner?.(rule, modules);
            if (record && simple && !nested && !css.media.mediaText) {
              if ((!record[1].nextCss && record[1].text !== css.ownerNode.textContent) || sheet)
                conflict = true;
              sheet = { file: record[0], revision: record[1].revision,
                ...(record[1].nextCss ? {local:record[1].local} : {}) };
            }
            if (!record && [...rule.style].some(related)) conflict = true;
            if (rule.cssRules?.length) conflict = true;
          } else if (rule.cssRules && !(rule instanceof CSSKeyframesRule))
            visit(rule.cssRules, true);
        }
      }
      visit(css.cssRules);
    }
  } catch {
    conflict = true;
  }
  return { sheet, inline, conflict };
}

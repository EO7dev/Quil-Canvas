// Compiled class names are stable over source changes. Only a live CSSOM
// rule carrying this exact disposable build's marker and declarations
// can supply CSS Module evidence. Do not trust link URLs or class hashes.
const nextMarker = "--quil-next-rule-proof";
const records = new Map(settings.records);
function nextModules() {
  const result = new Map([...records].filter(([, m]) => !m.nextCss));
  const expected = new Map();
  for (const [id, m] of records) for (const entry of m.nextCss ?? [])
    expected.set(entry.token, { id, entry });
  if (!expected.size) return result;
  const mounted = new Map(), rejected = new Set();
  try {
    function visit(rules, eligible) {
      for (const rule of rules) {
        if (rule instanceof CSSStyleRule) {
          const token = rule.style.getPropertyValue(nextMarker).trim();
          const binding = expected.get(token);
          if (binding) {
            if (mounted.has(token) || !eligible ||
                rule.style.getPropertyPriority(nextMarker) || rule.cssRules?.length ||
                !/^\.[\w-]+$/.test(rule.selectorText)) rejected.add(binding.id);
            else {
              const original = document.createElement("div").style;
              const actual = document.createElement("div").style;
              for (const [prop, value, important] of binding.entry.declarations)
                original.setProperty(prop, value, important ? "important" : "");
              for (const prop of rule.style)
                if (prop !== nextMarker)
                  actual.setProperty(prop, rule.style.getPropertyValue(prop), rule.style.getPropertyPriority(prop));
              // CSSOM exposes equivalent shorthand/longhand serialization;
              // compare the canonical declaration list, not emitted CSS bytes.
              const normalize = style => [...style].sort().map(p => [p, style.getPropertyValue(p), style.getPropertyPriority(p)]);
              if (JSON.stringify(normalize(original)) !== JSON.stringify(normalize(actual)))
                rejected.add(binding.id);
              else mounted.set(token, rule);
            }
          }
        }
        if (rule.cssRules) visit(rule.cssRules, false);
      }
    }
    for (const sheet of document.styleSheets)
      visit(sheet.cssRules, !sheet.disabled && !sheet.media.mediaText);
  } catch { return result; }
  for (const [id, entry] of records)
    if (entry.nextCss && !rejected.has(id) &&
        entry.nextCss.every(e => mounted.has(e.token))) {
      const rules = entry.nextCss.map(e => mounted.get(e.token));
      result.set(id, { ...entry, rules });
    }
  return result;
}
const previewDriver = {
  excluded: "#__next,nextjs-portal",
  root: () => document.querySelector("#__next") ?? document.body,
  failed: () => !!document.querySelector("#__next_error__"),
  modules: nextModules,
  styles: () => [],
  ruleOwner(rule, modules) {
    const item = modules.find(([, m]) => m.nextCss && m.rules?.includes(rule));
    return item && [item[0], {...item[1], local:item[1].nextCss[item[1].rules.indexOf(rule)].local}];
  },
  subscribe({ before }) {
    if (module.hot) module.hot.dispose(before);
  },
};

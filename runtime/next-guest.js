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
              // Lightning CSS can serialize complete border width/style/color
              // longhands as a border shorthand, implicitly adding the five
              // initial border-image values. Permit only this precise native
              // compiler canonicalization, and only when all twelve authored
              // side longhands are present. Any other transformation refuses.
              if (settings.bundler === "turbopack") {
                const reset = document.createElement("div").style;
                reset.setProperty("border", "1px solid black");
                const images = [...reset].filter(p => p.startsWith("border-image-"));
                const allSides = ["top","right","bottom","left"].every(side =>
                  ["width","style","color"].every(prop => original.getPropertyValue("border-"+side+"-"+prop)));
                if (allSides && images.length === 5 && images.every(p =>
                   !original.getPropertyValue(p) && actual.getPropertyValue(p) === reset.getPropertyValue(p) &&
                   !actual.getPropertyPriority(p))) {
                  // All these resets serialize as their initial values in
                  // CSSOM when produced by the native border shorthand.
                  for (const p of images) actual.removeProperty(p);
                }
              }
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
  globalOwner(rule, item, revision) {
    const marker=rule.style.getPropertyValue("--quil-global-rule-proof").trim();
    const record=records.get(item.owner);
    return record?.revision===revision && record.nextGlobals?.some(entry=>
      entry.token===marker&&entry.scope===item.scope&&entry.names.includes(item.name)) === true &&
      !rule.style.getPropertyPriority("--quil-global-rule-proof");
  },
  ruleOwner(rule, modules) {
    const item = modules.find(([, m]) => m.nextCss && m.rules?.includes(rule));
    return item && [item[0], {...item[1], local:item[1].nextCss[item[1].rules.indexOf(rule)].local}];
  },
  subscribe({ before, failed }) {
    if (settings.bundler === "turbopack") {
      let pending = false;
      const lifetime = new AbortController();
      const timer = setInterval(async () => {
        if (pending) return;
        pending = true;
        try {
          const response = await fetch(settings.generationPath, {headers:{"X-Quil-Mounted":String(settings.generation)},cache:"no-store",signal:AbortSignal.any([lifetime.signal,AbortSignal.timeout(15000)])});
          if(lifetime.signal.aborted)return;
          if (!response.ok) throw Error();
          const current = await response.json();
          if(lifetime.signal.aborted)return;
          if (!Number.isInteger(current.generation) || current.generation < settings.generation)
            throw Error();
          if (current.generation !== settings.generation) {
            clearInterval(timer);
            before();
            location.reload();
          }
        } catch { if (!lifetime.signal.aborted) failed(); }
        finally { pending = false; }
      },500);
      window.addEventListener("pagehide",()=>{lifetime.abort();clearInterval(timer);},{once:true});
    }
    // Webpack can replace the whole document without disposing this module.
    // Retire its bridge before the replacement loads, so the host never
    // sends a render check to a document that can no longer answer.
    if (settings.bundler === "webpack") {
      window.addEventListener("pagehide", event => {
        if (!event.persisted) before();
      });
    }
    if (typeof module !== "undefined" && module.hot) module.hot.dispose(before);
  },
};

import { styleCaller } from "./callers.ts";
import type { Callers } from "../runtime/callers.ts";
import type { Site } from "../runtime/instrument.ts";
import type { Evidence } from "../inspection/browser.ts";
import { refuse } from "./result.ts";
export function inspectGenerated(
  data: Evidence,
  site: Site | undefined,
  sites: Map<string, Site>,
  callers?: Callers,
) {
  const style = site?.style;
  if (!style || !data.generated || style.issue)
    return refuse(
      "UNSUPPORTED",
      style?.issue ?? "Unverified CSS-in-JS origin.",
      "Inspect the original library import and static width.",
    );
  const cannot = (): never =>
    refuse(
      "AMBIGUOUS_SOURCE",
      "Generated CSS and the original definition do not have a unique match.",
      "Inspect the active style cache, shared consumers and insertion order.",
    );
  const rules = data.generated;
  const caller = style.prop
    ? styleCaller(data, site, callers, style.prop)
    : undefined;
  const fields = caller
    ? [{ media: 0, start: caller.start, end: caller.end, value: caller.text }]
    : style.fields;
  if (
    data.blocked ||
    rules.length !== fields.length ||
    data.animated[data.instance]?.length ||
    data.overrides[data.instance]?.some((p) =>
      ["width", "inline-size", "block-size", "all"].includes(p),
    ) ||
    data.tag !== site.tag
  )
    return cannot();
  const consumers = new Set<string>();
  let current;
  for (const [i, field] of fields.entries()) {
    const rule = rules[i];
    if (
      style.library === "@emotion/styled"
        ? rule.cache !== "css" || rule.version !== null
        : rule.cache !== "active" || rule.version !== style.version
    )
      return cannot();
    if (
      rule.library !== style.library ||
      rule.min !== field.media ||
      rule.value !== field.value ||
      rule.important ||
      (rule.version && rule.version !== style.version) ||
      !rule.selector.match(/^\.[\w-]+$/) ||
      rule.selector !== rules[0].selector ||
      rule.cache !== rules[0].cache
    )
      return cannot();
    if (
      !rule.consumers.length ||
      new Set(rule.consumers.map((c) => c.id)).size !== rule.consumers.length
    )
      return cannot();
    for (const match of rule.consumers) {
      if (sites.get(match.site ?? "")?.style !== style || !match.id)
        return cannot();
      consumers.add(match.id);
    }
    if (rule.active) current = field;
  }
  if (!current || !consumers.size) return cannot();
  const match = /^(?:var\(--local, var\(--page, )?(\d+px)(?:\)\))?$/.exec(
    current.value,
  );
  if (
    !match ||
    (!/^\d+px$/.test(current.value) &&
      current.value !== "var(--local, var(--page, " + match[1] + "))")
  )
    return cannot();
  const start = current.start + current.value.indexOf(match[1]);
  const tokens = data.contexts?.[data.instance].tokens;
  if (
    current.value.startsWith("var(") &&
    (!tokens ||
      tokens["--local"] !== "" ||
      tokens["--page"] !== "" ||
      data.registered?.some((n) => n === "--local" || n === "--page"))
  )
    return cannot();
  const resolved = match[1];
  if (data.computed.width !== resolved) return cannot();
  return {
    kind: caller ? "caller" : "definition",
    library: style.library,
    version: style.version,
    definition: style.name,
    owner: {
      file: caller?.file ?? style.source.file,
      revision: caller?.revision ?? style.source.revision,
      start,
      end: start + match[1].length,
      expected: match[1],
    },
    reference: current,
    computed: resolved,
    consumers: [...consumers],
    rules,
    readOnly: true,
  };
}

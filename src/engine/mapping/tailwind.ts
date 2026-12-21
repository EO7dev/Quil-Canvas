import postcss from "postcss";
import type { Site } from "../runtime/instrument.ts";
import type { Evidence } from "../inspection/browser.ts";
import { decline, type Utilities } from "../runtime/tailwind.ts";
import { refuse } from "./result.ts";

function ambiguous(): never {
  return refuse(
    "AMBIGUOUS_SOURCE",
    "There is no unique authored width utility.",
    "Inspect duplicates, overrides and conflicting declarations.",
  );
}
export function traceWidth(
  data: Evidence,
  site: Site | undefined,
  output: Utilities | undefined,
  next: number,
) {
  if (!output)
    return decline("Unknown Tailwind compiler, input stylesheet or plugin.");
  if (!site || site.tag !== data.tag || !site.classes)
    return refuse(
      "DYNAMIC_SOURCE",
      "A single direct className literal is required.",
      "Inspect the receiving component and the caller.",
    );
  const { compiler, css } = output;
  if (compiler.scan !== site.source.file)
    return decline("The JSX file is outside the proven scan root.");
  const id = data.instance;
  const context = data.contexts?.[id];
  const literal = site.source.text.slice(site.classes.start, site.classes.end);
  if (
    data.sheetCount !== 1 ||
    !context ||
    literal !== context.classes ||
    data.blocked
  )
    return ambiguous();
  if (data.sheets.length !== 1 || data.sheets[0].file !== output.file)
    return decline("Unexpected stylesheet in the Tailwind preview.");
  const sheet = data.sheets[0];
  const variable =
    "--" + (compiler.prefix ? compiler.prefix + "-" : "") + "spacing";
  const conflict = (name: string) =>
    ["all", "width", "inline-size", "block-size", variable].includes(name);
  for (let node = id; node; node = data.parents[node]) {
    if (
      [data.opaque, data.overrides, data.animated].some((set) =>
        set[node]?.some(conflict),
      )
    )
      return ambiguous();
  }
  const tokens = [...literal.matchAll(/\S+/g)];
  const widths = tokens.filter((t) => /(^|:)(?:!?w-|!?size-)/.test(t[0]));
  if (!widths.length)
    return decline("No complete width utility in the authored class list.");
  const prefix = compiler.prefix ? compiler.prefix + ":" : "";
  const candidates = widths.map((t) => {
    const token = t[0];
    if (
      !token.startsWith(prefix) ||
      tokens.filter((x) => x[0] === token).length !== 1
    )
      return ambiguous();
    const match = /^(?:([a-z][a-z0-9]*):)?w-(\d+|\[(\d+)px\])(!?)$/.exec(
      token.slice(prefix.length),
    );
    if (!match)
      return decline(
        "Unsupported variant or coupled width and height utility.",
      );
    const min = match[1] ? compiler.breakpoints[match[1]] : 0;
    if (!Number.isSafeInteger(min)) return decline("Unknown breakpoint.");
    const pixels = match[3]
      ? Number(match[3])
      : Number(match[2]) * compiler.scale;
    const value = match[3]
      ? pixels + "px"
      : "calc(var(" + variable + ") * " + match[2] + ")";
    if (!match[3] && context.tokens[variable] !== compiler.scale + "px")
      return ambiguous();
    const start = site.classes!.start + t.index;
    const selector = "." + token.replace(/[^\w-]/g, (c) => "\\" + c);
    const replacement =
      prefix +
      (match[1] ? match[1] + ":" : "") +
      "w-[" +
      next +
      "px]" +
      match[4];
    return {
      token,
      selector,
      min,
      pixels,
      value,
      important: !!match[4],
      candidate: { start, end: start + token.length, replacement },
      order: -1,
      active: false,
      emitted: { start: 0, end: 0 },
    };
  });
  // A replacement can change compiler order between two utilities at the
  // same breakpoint. Refuse before offering an unstable candidate.
  if (new Set(candidates.map((c) => c.min)).size !== candidates.length)
    return ambiguous();
  const [viewport] = JSON.parse(data.viewport);
  let index = 0;
  postcss.parse(css).walkRules((rule) => {
    const proof = sheet.rules[index++];
    if (!proof) return ambiguous();
    const entry = candidates.find((c) => c.selector === rule.selector);
    if (!entry) {
      const affectsWidth = rule.nodes.some(
        (n) =>
          n.type === "decl" &&
          ["all", "width", "inline-size", "block-size"].includes(n.prop),
      );
      if (
        affectsWidth &&
        (proof.matches.some((m) => m.ids.includes(id)) ||
          tokens.some(
            (t) =>
              rule.selector === "." + t[0].replace(/[^\w-]/g, (c) => "\\" + c),
          ))
      )
        return ambiguous();
      return;
    }
    const d = rule.nodes[0];
    if (
      entry.order !== -1 ||
      rule.nodes.length !== 1 ||
      d.type !== "decl" ||
      d.prop !== "width" ||
      d.value !== entry.value ||
      !!d.important !== entry.important ||
      proof.layer !== "utilities"
    )
      return ambiguous();
    const parent = rule.parent;
    if (
      parent?.type !== "atrule" ||
      (entry.min
        ? parent.name !== "media" ||
          parent.params !== "(width >= " + entry.min + "px)"
        : parent.name !== "layer")
    )
      return ambiguous();
    if (
      proof.active !== viewport >= entry.min ||
      (proof.active &&
        (!proof.matches.some((m) => m.ids.includes(id)) ||
          !proof.accepted.includes("width") ||
          proof.important.includes("width") !== entry.important))
    )
      return ambiguous();
    entry.order = index;
    entry.active = proof.active;
    entry.emitted = {
      start: d.source!.start!.offset,
      end: d.source!.end!.offset,
    };
  });
  if (index !== sheet.rules.length || candidates.some((c) => c.order < 0))
    return decline(
      "The fresh stylesheet did not emit every authored width utility.",
    );
  const priority = [...candidates].sort(
    (a, b) => Number(b.important) - Number(a.important) || b.order - a.order,
  );
  const win = priority.find((c) => c.active);
  if (!win || data.computed.width !== win.pixels + "px") return ambiguous();
  if (
    tokens.some((t) => t[0] === win.candidate.replacement && t[0] !== win.token)
  )
    return ambiguous();
  const higher = priority.slice(0, priority.indexOf(win));
  const max = higher.length ? Math.min(...higher.map((c) => c.min)) : null;
  return {
    ...win,
    compiler,
    layer: "utilities",
    range: [win.min, max],
    file: site.source.file,
    revision: site.source.revision,
    readOnly: true,
    scopes: [
      {
        scope: "instance",
        enabled: false,
        reason: "A host class does not prove an isolated React caller.",
      },
      {
        scope: "page",
        enabled: false,
        reason: "Page ownership has not been verified.",
      },
      {
        scope: "global",
        enabled: false,
        reason:
          "The component definition and overrides are unknown. The project spacing scale is protected.",
      },
    ],
  };
}

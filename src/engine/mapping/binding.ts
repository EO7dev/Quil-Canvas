import type {
  Binding,
  Observation,
  InstanceId,
  Source,
  Scope,
  Property,
  Version,
} from "../../../contracts/Quil-Engine-Contract";
import type { Evidence } from "../inspection/browser.ts";
import type { Site } from "../runtime/instrument.ts";
import { cascade, type CascadeOptions } from "./cascade.ts";
import { appearance } from "../commands/appearance.mjs";
import { refuse } from "./result.ts";
export const version = ({ file, revision }: Source): Version => ({
  file,
  revision,
});
export const requireShared = () =>
  refuse(
    "SCOPE_REQUIRED",
    "This source affects multiple mounted instances.",
    "Review the current impact and explicitly confirm shared inspection.",
  );

// Pure source decision. No filesystem access, page operations or grants.
export function resolveBinding(
  observation: Observation,
  property: Property,
  scope: Scope,
  data: Evidence,
  site: Site | undefined,
  sources: readonly Source[],
  options?: CascadeOptions,
): Binding {
  if (!site || site.tag !== data.tag)
    refuse(
      "UNMAPPED",
      "No original JSX site for this element.",
      "Inspect an instrumented project component.",
    );
  let match;
  if (property === "text") {
    if (!site.literal || !data.literal)
      refuse(
        "DYNAMIC_SOURCE",
        "Text comes from an expression or nested elements.",
        "Choose a single literal JSX text node.",
      );
    const literal = site.source.text.slice(
      site.literal.start,
      site.literal.end,
    );
    // Legacy exact substring mapping is unchanged. For one bounded
    // single-line JSXText span, the original parser's decoded value may
    // match entity-escaped copy; return the whole raw source span. Do not
    // guess a decoded range, normalize multiple lines, or join expressions.
    const value = literal === data.text ? literal : literal.trim();
    const exact=!!value&&value===data.text;
    const decoded=!/[\r\n\t]/.test(literal)&&appearance.validText(site.literalValue)&&site.literalValue===data.text;
    if(!exact&&!decoded)refuse("AMBIGUOUS_SOURCE","Rendered text differs from the original literal.");
    const start=exact?site.literal.start+literal.indexOf(value):site.literal.start;
    match = {
      source: site.source,
      span: { start, end: exact?start+value.length:site.literal.end },
      affected: data.repeated,
    };
  } else match = cascade(data, property, sources, options);
  if (!match.affected.includes(data.instance))
    return refuse("STALE_TARGET", "Selected instance disappeared.");
  if (scope === "instance" && match.affected.length > 1) return requireShared();

  return {
    target: observation.target,
    property,
    owner: version(match.source),
    span: { ...match.span },
    dependencies: sources.map(version),
    syntax: property === "text" ? "jsx-literal" : "css",
    scope,
    affected: match.affected as InstanceId[],
    impactSummary:
      match.affected.length +
      " mounted target(s) for " +
      property +
      " in " +
      match.source.file +
      ". Other routes and future data are unknown.",
  };
}

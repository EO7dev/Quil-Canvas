import { appearance } from "../src/engine/commands/appearance.mjs";
import { compiledSchema, compiledOwner } from "./compiled.mjs";
import { locate } from "./visual.mjs";
import { z } from "zod";
import {
  openSources,
  originalSites,
  resolveBinding,
} from "../dist/sites.mjs";
import { hash } from "../src/engine/project/disk.ts";
import { refuse } from "../src/engine/mapping/result.ts";

const id = z.uuid(),
  revision = z.string().regex(/^[a-f0-9]{64}$/);
const count = z.int().nonnegative(),
  dimension = z.number().nonnegative();
const word = z.string().max(512),
  list = z.array(word).max(2048);
const entries = z.record(id, list);
const rule = z.strictObject({
  layer: word.nullable(),
  active: z.boolean(),
  accepted: list,
  important: list,
  matches: z.array(
    z.strictObject({ selector: word, ids: z.array(id).max(4096) }),
  ),
});
const request = z.strictObject({
  property: z.enum([
    "width",
    "height",
    "border-radius",
    "padding",
    "justify-self",
    "text",
  ]),
  review: id.optional(),
  previous: revision.optional(),
  proof: z.strictObject({
    compiled: compiledSchema,
    generation: count,
    document: id,
    epoch: count,
    ordinal: count,
    textHash: revision.nullable(),
    activation: z
      .strictObject({ activation: count, version: revision, id: word })
      .nullable(),
    context: z.strictObject({
      layout: count,
      state: count,
      routeInstance: id,
      viewport: z.strictObject({ width: dimension, height: dimension }),
      scenario: z.literal("verified").nullable(),
      states: list,
    }),
    loaded: z
      .array(z.strictObject({ file: id, revision, output: revision }))
      .min(1)
      .max(128),
    data: z.strictObject({
      instance: id,
      site: id,
      classes: z.null(),
      text: z.null(),
      tag: word,
      parent: id.nullable(),
      bounds: z.strictObject({
        x: z.number(),
        y: z.number(),
        width: dimension,
        height: dimension,
      }),
      computed: z.record(
        z.enum(["width", "height", "padding", "border-radius", "justify-self"]),
        word,
      ),
      literal: z.boolean(),
      viewport: word,
      repeated: z.array(id).max(4096),
      sheets: z
        .array(z.strictObject({ file: id, rules: z.array(rule) }))
        .max(127),
      blocked: z.enum(["UNSUPPORTED", "AMBIGUOUS_SOURCE"]).nullable(),
      parents: z.record(id, id),
      overrides: entries,
      animated: entries,
      opaque: entries,
      layers: list,
    }),
  }),
});

export function mappingSession(now = Date.now) {
  const reviews = new Map(),
    traces = new Map();
  function remember(store, key, fingerprint) {
    for (const [k, v] of store) if (now() >= v.until) store.delete(k);
    if (store.size >= 64) store.delete(store.keys().next().value);
    store.set(key, { fingerprint, until: now() + 15000 });
  }
  return async (lease, session, input, cases = []) => {
    const parsed = request.safeParse(input);
    if (!parsed.success) refuse("INVALID_INPUT", "Malformed mapping evidence.");
    const { property, proof, review, previous } = parsed.data;
    const { data, loaded, activation } = proof;
    const fingerprint = hash(
      JSON.stringify([
        lease.projectId ?? lease.catalog.id,
        lease.generation ?? lease.catalog.generation,
        session,
        property,
        proof,
      ]),
    );
    if (previous || review) {
      const grant = review ? reviews.get(review) : traces.get(previous);
      if (review) reviews.delete(review);
      if (
        (previous && review) ||
        !grant ||
        grant.fingerprint !== fingerprint ||
        now() >= grant.until
      )
        refuse(
          "STALE_TARGET",
          "Review or trace expired or the selection changed.",
        );
    }
    const trace = previous ?? hash(crypto.randomUUID());
    if (
      !!activation !== !!proof.context.scenario ||
      (activation &&
        !cases?.some(
          (c) =>
            !c.stale &&
            c.id === activation.id &&
            c.version === activation.version,
        ))
    )
      refuse("UNVERIFIED", "The scenario is no longer verified.");
    const names = lease.pathFor ? { get: lease.pathFor } : new Map(
      lease.authored.map((name) => [lease.resolve(name).file, name]),
    );
    if (
      new Set(loaded.map((x) => x.file)).size !== loaded.length ||
      new Set(data.sheets.map((x) => x.file)).size !== data.sheets.length ||
      new Set(data.repeated).size !== data.repeated.length ||
      !data.repeated.includes(data.instance)
    )
      refuse("INVALID_INPUT", "Inconsistent mapping evidence.");
    const files = loaded.map(({ file, revision }, i) => {
      const name = names.get(file);
      if (
        !name ||
        !(i ? /\.css$/ : /\.[jt]sx?$/).test(name) ||
        lease.resolve(name).revision !== revision
      )
        refuse(
          "STALE_REVISION",
          "The loaded module does not match the source index.",
        );
      return name;
    });
    for (const sheet of data.sheets) {
      if (!loaded.slice(1).some((m) => m.file === sheet.file))
        refuse("UNMAPPED", "Unknown stylesheet.");
      sheet.file = names.get(sheet.file);
    }
    if (Object.keys(data.parents).length > 4096)
      refuse("UNSUPPORTED", "The document is too large.");
    for (const key in data.parents) {
      let node = key;
      for (let depth = 0; node; depth++) {
        if (depth > 256) refuse("INVALID_INPUT", "Invalid ancestor chain.");
        node = data.parents[node];
      }
    }
    const project = openSources(lease.root, files, [], !!proof.compiled, lease);
    try {
      const { site, callers } = await originalSites(
        project,
        files[0],
        proof.ordinal,
        lease.analysisScope,
      );
      if (!site || site.id !== data.site)
        refuse("UNMAPPED", "The marker does not match this source revision.");
      if (property === "text" && site?.literal) {
        const raw = site.source.text.slice(
          site.literal.start,
          site.literal.end,
        );
        const decoded=!/[\r\n\t]/.test(raw)&&appearance.validText(site.literalValue)?[site.literalValue]:[];
        data.text =
          [raw, raw.trim(),...decoded].find((v) => hash(v) === proof.textHash) ?? null;
      }
      let generated;
      if (proof.compiled) {
        if (
          property !== "width" ||
          site.tag !== data.tag ||
          (proof.compiled.file && loaded[1]?.file !== proof.compiled.file)
        )
          refuse("UNMAPPED", "The style identity changed.");
        const c = compiledOwner(
          proof.compiled,
          site.source,
          locate(site.source, site.id, lease.analysisScope),
          project.sources,
          data.computed.width,
        );
        generated = {
          owner: { file: c.source.file, revision: c.source.revision },
          span: { start: c.start, end: c.end },
          syntax: c.syntax,
          dependencies: project.sources.map(({ file, revision }) => ({
            file,
            revision,
          })),
        };
      }
      let cssWinner;
      const binding =
        generated ??
        resolveBinding(
          { target: { instance: data.instance, site: data.site } },
          property,
          "shared",
          data,
          site,
          project.sources,
          { scope: lease.analysisScope, winner: w => { cssWinner = w; } },
        );
      const winner = generated
        ? {
            conditions: proof.compiled.media,
            layer: proof.compiled.layer || null,
          }
        : property === "text"
          ? null
          : cssWinner;
      project.check();
      const affected = generated
          ? generated.syntax === "tailwind"
            ? data.repeated.length
            : proof.compiled.affected
          : binding.affected.length,
        shared = affected > 1;
      if (!previous) remember(traces, trace, fingerprint);
      const ownerId = hash(
        JSON.stringify([session, binding.owner, binding.span]),
      );
      const result = {
        trace,
        ownerId,
        conditional: !!winner?.conditions.length,
        property,
        affected,
        scope: shared ? "shared" : "mounted",
        coverage: "mounted-only",
        editable: false,
        computed: data.computed[property] ?? null,
        conditions: winner?.conditions ?? [],
        layer: winner?.layer ?? null,
      };
      if (shared && !review) {
        const token = crypto.randomUUID();
        remember(reviews, token, fingerprint);
        return { ...result, review: token };
      }
      const source = project.sources.find((s) => s.file === binding.owner.file);
      const { start, end } = binding.span;
      return {
        ...result,
        owner: binding.owner,
        line: source.text.slice(0, start).split(/\r\n?|\n/).length,
        span: binding.span,
        authored: source.text.slice(start, end),
        jsx: {
          file: files[0],
          span: site.opening,
          component: site.component,
          callers,
        },
        syntax: binding.syntax,
        dependencies: binding.dependencies,
      };
    } finally {
      project.close();
    }
  };
}

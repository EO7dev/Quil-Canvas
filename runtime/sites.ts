import { createHash } from "node:crypto";
import type { Site } from "../src/engine/runtime/instrument.ts";
import type { Plugin } from "vite";
type Transform = Extract<Plugin["transform"], (...args: never[]) => unknown>;
import { relative, sep } from "node:path";
import { developmentPlugin } from "../src/engine/runtime/instrument.ts";
import { openSources } from "../src/engine/project/sources.ts";

// A reproducible UUIDv8 binds the marker to its original opening tag.
// Use the host revision and AST location when verifying the guest marker.
export function marker(source: Site["source"], start: number) {
  const key = createHash("sha256")
    .update(JSON.stringify([source.file, source.revision, start]))
    .digest("hex");
  return [
    key.slice(0, 8),
    key.slice(8, 12),
    "8" + key.slice(13, 16),
    "a" + key.slice(17, 20),
    key.slice(20, 32),
  ].join("-") as Site["id"];
}

// Use a fresh snapshot for each hot replacement. These markers grant no edit permissions.
export async function mark(
  context: ThisParameterType<Transform>,
  root: string,
  id: string,
  code: string,
  options: Parameters<Transform>[2],
) {
  const name = relative(root, id).split(sep).join("/");
  if (
    !/\.[jt]sx?$/.test(name) ||
    name.split("/").some((x) => !x || x.startsWith(".") || x === "node_modules")
  )
    return;
  if (!code.includes("<") || name.endsWith(".ts")) return;
  const sources = openSources(root, [name]);
  try {
    const tool = developmentPlugin(
      sources,
      false,
      undefined,
      false,
      true,
      marker,
    );
    const transform = tool.plugin.transform;
    if (typeof transform === "function")
      return await transform.call(context, code, id, options);
  } finally {
    sources.close();
  }
}

// The host recomputes JSX locations from the leased bytes. The wire supplies
// only a module identity and the index of the marker in emitted source order.
export { resolveBinding } from "../src/engine/mapping/binding.ts";
export { rank } from "../src/engine/mapping/cascade.ts";
export { openSources };
export async function originalSites(
  project: ReturnType<typeof openSources>,
  name: string,
  ordinal: number,
) {
  const tool = developmentPlugin(
    project,
    false,
    undefined,
    false,
    true,
    marker,
  );
  const transform = tool.plugin.transform;
  const entry = [...project.byPath].find(([, s]) => s.file === name);
  if (!entry || typeof transform !== "function") return {};
  await transform.call(
    { environment: { name: "client" } } as ThisParameterType<Transform>,
    entry[1].text,
    entry[0],
    { ssr: false } as Parameters<Transform>[2],
  );
  const site = [...tool.sites.values()].sort(
    (a, b) => a.opening.start - b.opening.start,
  )[ordinal];
  return {
    site,
    callers: site ? tool.invocationCandidates(site).map((c) => c.opening) : [],
  };
}
export { rawSpan } from "../src/engine/mapping/cascade.ts";

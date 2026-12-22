import type { Plugin } from "vite";
type Transform = Extract<Plugin["transform"], (...args: never[]) => unknown>;
import { relative, sep } from "node:path";
import { developmentPlugin } from "../src/engine/runtime/instrument.ts";
import { openSources } from "../src/engine/project/sources.ts";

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
    !/\.[jt]sx$/.test(name) ||
    name.split("/").some((x) => !x || x.startsWith(".") || x === "node_modules")
  )
    return;
  const sources = openSources(root, [name]);
  try {
    const tool = developmentPlugin(sources, false, undefined, false, true);
    const transform = tool.plugin.transform;
    if (typeof transform === "function")
      return await transform.call(context, code, id, options);
  } finally {
    sources.close();
  }
}

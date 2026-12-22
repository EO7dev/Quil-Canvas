import { nextDriver } from "./next.mjs";
import { reactVite } from "./react-vite.mjs";
// Only reviewed, bundled drivers may supply a child executable or plugin.
// Manifest strings never become module paths.
const adapters = new Map([
  ["next", Object.freeze(nextDriver)],
  ["react-vite", Object.freeze(reactVite)],
]);
export function runtimeFor(framework) {
  return adapters.get(framework);
}

// Keep legacy source-matched, interaction-only attachment for uncategorized
// workspaces. It cannot claim a driver, request a plugin or start a process.
const plain = Object.freeze({ matches: reactVite.matches });
export function attachmentFor(framework) {
  return (
    (framework === "next" ? undefined : runtimeFor(framework)) ??
    (["other", "unknown"].includes(framework) ? plain : undefined)
  );
}

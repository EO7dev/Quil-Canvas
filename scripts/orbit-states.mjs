import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { createRegistry } from "../dist/project.cjs";
import { scenarioRegistry } from "../runtime/scenarios.mjs";

// Only the practice launcher calls this. Never load guest JavaScript into the host.
export async function registerOrbit(root, state) {
  const catalog = createRegistry();
  function unwrap(result) {
    if (!result.ok) throw Error(result.error.message);
    return result.value;
  }
  try {
    const [project] = unwrap(
      await catalog.port.discover(unwrap(await catalog.grant(root))),
    );
    unwrap(await catalog.port.selectWorkspace(project.id, "npm"));
    const lease = () => catalog.lease(project.id);
    const registry = scenarioRegistry(lease, state);
    const scenes = JSON.parse(
      await readFile(join(root, "scenes.json"), "utf8"),
    );
    const dependencies = ["fixtures.js"].map((path) => ({
      path,
      revision: lease().resolve(path).revision,
    }));
    const scenarios = scenes.map(([route, fixture, label, scope = "page"]) => ({
      route,
      fixture,
      label,
      scope,
      id: "orbit." + fixture,
      expected: fixture,
      kind: "fixture",
      adapter: "orbit",
      dependencies,
    }));
    const existing = registry.list();
    const missing = scenarios.filter(
      (item) => !existing.some((e) => e.id === item.id),
    );
    if (missing.length)
      await registry.run("register_scenarios", { scenarios: missing });
    if (existing.some((e) => e.id.startsWith("orbit.") && e.stale))
      console.warn(
        "Orbit fixture source changed. Review stale cases before re-registering.",
      );
  } finally {
    await catalog.shutdown();
  }
}

import scenes from "./scenes.json";

// This provider is scoped to a single preview frame. Never contact a server.
export function installOrbit(render) {
  const providers = (globalThis.__quilOfflineCases ??= new Map());
  const cases = scenes.map(([route, fixture]) => ({
    route,
    fixture,
    id: "orbit." + fixture,
    kind: "fixture",
    expected: fixture,
  }));
  let active = null;
  function change(value) {
    active = value;
    render(value);
    return true;
  }
  const provider = {
    offline: true,
    cases,
    capture: () => active,
    apply(fixture, signal) {
      if (
        signal.aborted ||
        !cases.some(
          (c) => c.fixture === fixture && c.route === location.pathname,
        )
      )
        return false;
      return change(fixture);
    },
    restore: change,
  };
  providers.set("orbit", provider);
  return () => {
    if (providers.get("orbit") === provider) providers.delete("orbit");
  };
}

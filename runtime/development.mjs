// Import only in development. Supply an isolated data client or component
// boundary. This adapter never patches global fetch or falls through to a server.
export function offlineClient(routes, signal) {
  const table = new Map(
    routes.map(({ path, status = 200, body, hold = false }) => {
      if (
        typeof path !== "string" ||
        !/^\/(?!\/)[a-zA-Z0-9_/-]+$/.test(path) ||
        !Number.isInteger(status) ||
        status < 200 ||
        status > 599
      )
        throw Error("INVALID_FIXTURE");
      return [path, { status, body: structuredClone(body), hold }];
    }),
  );
  if (table.size !== routes.length) throw Error("DUPLICATE_ROUTE");
  return async (path, { method = "GET" } = {}) => {
    signal.throwIfAborted();
    if (method !== "GET" || !table.has(path)) throw Error("OFFLINE_ONLY");
    const { status, body, hold } = table.get(path);
    if (hold)
      return new Promise((_, reject) =>
        signal.addEventListener("abort", () => reject(signal.reason), {
          once: true,
        }),
      );
    return Response.json(body, { status });
  };
}
export function installCases(name, definitions, { read, render, restore }) {
  const providers = (globalThis.__quilOfflineCases ??= new Map());
  const entries = new Map(definitions.map((d) => [d.fixture, d]));
  if (providers.has(name) || entries.size !== definitions.length)
    throw Error("DUPLICATE_PROVIDER");
  const provider = {
    offline: true,
    cases: definitions,
    capture: read,
    restore,
    apply(fixture, signal) {
      const item = entries.get(fixture);
      if (!item) return false;
      const client = offlineClient(item.responses ?? [], signal);
      return render({
        kind: item.kind,
        data: structuredClone(item.data),
        client,
        signal,
      });
    },
  };
  providers.set(name, provider);
  return () => {
    if (providers.get(name) === provider) providers.delete(name);
  };
}

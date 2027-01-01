// Local launcher inputs only. Never resolve service credentials from a project,
// serialized config, hosted editor, draft, agent or comparison request.
export function nextServices({ postgres, network = false } = {}) {
  const values = {};
  const labels = [];
  if (postgres !== undefined) {
    try {
      const url = new URL(postgres);
      if (
        !["postgres:", "postgresql:"].includes(url.protocol) ||
        !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
        !/^\/[\w-]+$/.test(url.pathname) ||
        url.search ||
        url.hash ||
        !url.username ||
        !url.password ||
        /[\s\0]/.test(postgres)
      )
        throw Error();
      values.POSTGRES_URL = postgres;
      labels.push("POSTGRES_URL · " + url.host + url.pathname);
    } catch {
      throw Error(
        "Expected a local preview database with a named database and credentials.",
      );
    }
  }
  if (network) {
    for (const name of [
      "HTTPS_PROXY",
      "HTTP_PROXY",
      "NO_PROXY",
      "NODE_EXTRA_CA_CERTS",
      "NODE_USE_ENV_PROXY",
    ]) {
      const v = process.env[name];
      if (!v) continue;
      if (["HTTPS_PROXY", "HTTP_PROXY"].includes(name)) {
        const url = URL.parse(v);
        if (
          !url ||
          !["http:", "https:"].includes(url.protocol) ||
          url.username ||
          url.password ||
          url.search ||
          url.hash ||
          url.pathname !== "/"
        )
          throw Error("Only credential-free HTTP proxies are supported.");
      }
      values[name] = v;
    }
    labels.push("system proxy and CA settings");
  }
  return Object.freeze({
    database: postgres !== undefined,
    label: labels.join(" · "),
    environment: () => ({ ...values }),
  });
}

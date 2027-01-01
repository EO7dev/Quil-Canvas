import type { LiveServer } from "../../../contracts/Quil-Engine-Contract";

// Catalog entries are relative to the application. Observed paths are
// already mounted and must never be prefixed a second time.
export function mountedPath(
  server: Pick<LiveServer, "basePath" | "trailingSlash">,
  path: string,
) {
  if (!server.basePath && !server.trailingSlash) return path;
  const base = server.basePath ?? "";
  const value = base + (path === "/" ? "" : path);
  if (!value) return "/";
  return server.trailingSlash &&
    !value.endsWith("/") &&
    !value.includes("*") &&
    !/\.[^/]+$/.test(value)
    ? value + "/"
    : value;
}

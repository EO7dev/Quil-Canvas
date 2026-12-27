import { version } from "./project.mjs";

// Informational only. No downloaded metadata is ever executed.
export async function checkVersion(request = fetch) {
  try {
    const response = await request(
      "https://registry.npmjs.org/@quil%2fconnect/latest",
      {
        redirect: "error",
        signal: AbortSignal.timeout(5000),
        credentials: "omit",
      },
    );
    if (!response.ok) throw Error();
    let text = "";
    for await (const part of response.body) {
      if (text.length + part.length > 65536) throw Error();
      text += Buffer.from(part).toString("utf8");
    }
    const { name, version: next } = JSON.parse(text);
    if (
      name !== "@quil/connect" ||
      typeof next !== "string" ||
      !/^(0|[1-9]\d{0,5})(\.(0|[1-9]\d{0,5})){2}$/.test(next)
    )
      throw Error();
    const parts = next.split(".").map(Number);
    const delta = version
      .split(".")
      .map((n, i) => parts[i] - Number(n))
      .find((n) => n !== 0);
    if (!delta) return "Current release: " + version;
    if (delta < 0)
      return "The registry is behind this installation. Keep " + version + ".";
    if (parts[0] !== 1)
      return "Major version changed. Review compatibility before upgrading.";
    return (
      "Available: " +
      next +
      ". Stop the previous session before using npx @quil/connect@" +
      next
    );
  } catch {
    throw Error("UPDATE");
  }
}

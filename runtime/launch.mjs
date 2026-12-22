// Translate a deliberately small grammar into Vite API arguments. Never execute
// script text. Unknown semantics belong to the existing agent's own tooling.
export function viteLaunch(command) {
  if (
    typeof command !== "string" ||
    command.length > 512 ||
    !/^[a-zA-Z0-9. =_-]+$/.test(command)
  )
    return;
  const tokens = command.trim().split(/ +/);
  if (tokens.shift() !== "vite") return;
  if (["dev", "serve"].includes(tokens[0])) tokens.shift();
  const seen = new Set(),
    plan = {};
  while (tokens.length) {
    const [key, inline, ...extra] = tokens.shift().split("=");
    if (extra.length || seen.has(key)) return;
    seen.add(key);
    if (key === "--strictPort" && inline === undefined) continue;
    const value = inline ?? tokens.shift();
    if (!value) return;
    if (key === "--host" && value === "127.0.0.1") continue;
    if (
      key === "--mode" &&
      /^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(value) &&
      value !== "local"
    )
      plan.mode = value;
    else if (
      key === "--port" &&
      /^[1-9]\d{3,4}$/.test(value) &&
      +value >= 1024 &&
      +value <= 65535
    )
      plan.port = Number(value);
    else return;
  }
  return plan;
}

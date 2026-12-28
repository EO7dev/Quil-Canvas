import { createServer } from "node:net";
import { createHmac, timingSafeEqual, randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join, delimiter, isAbsolute, relative } from "node:path";
import { readFile, writeFile, lstat, realpath } from "node:fs/promises";
import { agentTools } from "../runtime/agent-tools.mjs";
import { checkRoot, hash } from "../src/engine/project/disk.ts";

const run = promisify(execFile);
export async function executable(name, root) {
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (!isAbsolute(dir) || dir.split(/[\\/]/).includes("node_modules"))
      continue;
    const path = await realpath(
      join(dir, name + (process.platform === "win32" ? ".exe" : "")),
    ).catch(() => null);
    if (
      !path ||
      !relative(root, path).startsWith(
        ".." + (process.platform === "win32" ? "\\" : "/"),
      )
    )
      continue;
    if (
      await lstat(path).then(
        (s) => s.isFile(),
        () => false,
      )
    )
      return path;
  }
}

export async function register(session, root, claude, preferred) {
  const bytes = await readFile(new URL("./relay.cjs", import.meta.url));
  const relay = join(session.dir, "relay-" + hash(bytes) + ".cjs");
  try {
    await writeFile(relay, bytes, { flag: "wx", mode: 0o600 });
  } catch (e) {
    if (
      e.code !== "EEXIST" ||
      !(await lstat(relay)).isFile() ||
      !(await readFile(relay)).equals(bytes)
    )
      throw e;
  }
  const args = [process.execPath, relay, session.path];
  if (!claude) {
    console.error(
      "MCP stdio configuration: " +
        JSON.stringify({ command: args[0], args: args.slice(1) }),
    );
    // Print a session-scoped configuration. Never overwrite user or team settings.
    const stdio = {command: args[0], args: args.slice(1)};
    if (preferred === "codex")
      console.error("[mcp_servers.quil]\ncommand = " + JSON.stringify(stdio.command) +
        "\nargs = " + JSON.stringify(stdio.args));
    if (preferred === "opencode")
      console.error(JSON.stringify({mcp:{quil:{type:"local",command:args,enabled:true}}}));
    if (preferred === "antigravity" || preferred === "claude")
      console.error(JSON.stringify({mcpServers:{quil:stdio}}));
    return;
  }
  const bin = await executable("claude", root.path);
  if (!bin) throw Error("Claude Code unavailable");
  await checkRoot(root);
  // Claude add refuses a duplicate local name. Never remove an existing server.
  await run(
    bin,
    [
      "mcp",
      "add",
      "--transport",
      "stdio",
      "--scope",
      "local",
      "quil",
      "--",
      ...args,
    ],
    { cwd: root.path, windowsHide: true, timeout: 15000, maxBuffer: 65536 },
  );
  console.error(
    "Quil registered locally. Reconnect Claude Code in this workspace.",
  );
}

export async function bridge(host, session, root) {
  const key = randomBytes(32).toString("hex");
  const mac = (side, data) =>
    createHmac("sha256", key).update(side).update(data).digest();
  const sockets = new Set();
  let active,
    closing = false,
    drain = Promise.resolve();
  const listener = createServer((socket) => {
    sockets.add(socket);
    socket.setTimeout(5000, () => socket.destroy());
    socket.on("error", () => socket.destroy());
    let challenge, server;
    function handshake() {
      const value = socket.read(32);
      if (!value) return;
      if (!challenge) {
        challenge = randomBytes(32);
        socket.write(Buffer.concat([mac("host", value), challenge]));
        return;
      }
      socket.off("readable", handshake);
      if (closing || active || !timingSafeEqual(value, mac("agent", challenge)))
        return socket.destroy();
      socket.setTimeout(0);
      active = socket;
      let connected = false;
      const restricted = {
        async agent(name, args) {
          if (!connected && !["connect", "get_capabilities"].includes(name))
            throw Object.assign(Error(), { reason: "CONNECT_REQUIRED" });
          if (closing || socket.destroyed || active !== socket) throw Error();
          await checkRoot(root);
          if (closing || socket.destroyed || active !== socket) throw Error();
          const value = await host.agent(name, args);
          if (name === "connect") connected = true;
          if (name === "disconnect") connected = false;
          return value;
        },
      };
      const tools = agentTools(restricted, "--hybrid", socket, socket);
      server = tools.server;
      server.onclose = () => socket.destroy();
      server.connect(tools.transport).catch(() => socket.destroy());
    }
    socket.on("readable", handshake);
    socket.once("close", () => {
      sockets.delete(socket);
      if (active !== socket) return;
      drain = Promise.allSettled([
        server.close(),
        host.agent("disconnect"),
      ]).then(() => {
        active = undefined;
      });
    });
  });
  listener.maxConnections = 8;
  await new Promise((resolve, reject) => {
    listener.once("error", reject);
    listener.listen(0, "127.0.0.1", resolve);
  });
  async function close() {
    closing = true;
    for (const s of sockets) s.destroy();
    await new Promise((resolve) => listener.close(resolve));
    await drain;
  }
  try {
    await session.publish({ port: listener.address().port, key });
  } catch (e) {
    await close();
    throw e;
  }
  return close;
}

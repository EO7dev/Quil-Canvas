// Installed as a small, versioned, dependency-free stdio adapter. No browser credentials.
const net = require("node:net");
const fs = require("node:fs");
const { createHmac, timingSafeEqual, randomBytes } = require("node:crypto");
function fail() {
  console.error(
    "Quil Connect unavailable. Start it in this project with agent support and reconnect.",
  );
  process.exit(1);
}
try {
  const path = process.argv[2],
    stat = fs.lstatSync(path);
  if (
    !stat.isFile() ||
    stat.size > 1024 ||
    (process.getuid && (stat.uid !== process.getuid() || stat.mode & 0o077))
  )
    fail();
  const { port, key, version } = JSON.parse(fs.readFileSync(path, "utf8"));
  if (
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !/^1\./.test(version) ||
    !/^[a-f0-9]{64}$/.test(key)
  )
    fail();
  const s = net.createConnection({ host: "127.0.0.1", port });
  const nonce = randomBytes(32);
  const mac = (side, data) =>
    createHmac("sha256", key).update(side).update(data).digest();
  s.setTimeout(5000, fail);
  s.on("error", fail);
  s.once("connect", () => s.write(nonce));
  function handshake() {
    const reply = s.read(64);
    if (!reply) return;
    s.off("readable", handshake);
    if (!timingSafeEqual(reply.subarray(0, 32), mac("host", nonce))) fail();
    s.write(mac("agent", reply.subarray(32)));
    s.setTimeout(0);
    process.stdin.pipe(s);
    s.pipe(process.stdout);
    s.on("end", () => process.stdin.pause());
  }
  s.on("readable", handshake);
  s.once("close", () => process.exit(0));
} catch {
  fail();
}

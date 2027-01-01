// Exercise the shipped CLI outside of this checkout, including paths with spaces.
import {execFileSync, spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {readFileSync, mkdtempSync, rmSync, existsSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join, resolve} from "node:path";
import assert from "node:assert/strict";
import {version} from "../connector/project.mjs";

const origin = process.env.QUIL_STUDIO_ORIGIN || "";
const tar = resolve("dist/quil-connect-" + version + ".tgz");
const sha256 = createHash("sha256").update(readFileSync(tar)).digest("hex");
if (process.env.QUIL_EXPECTED_SHA256)
  assert.equal(sha256, process.env.QUIL_EXPECTED_SHA256, "Candidate digest mismatch");
const prefix = mkdtempSync(join(tmpdir(), "Quil package "));
const npm = process.env.npm_execpath;
try {
  const args = ["install", "--prefix", prefix, "--offline", "--ignore-scripts", "--no-audit", "--no-fund", tar];
  execFileSync(npm ? process.execPath : "npm", npm ? [npm, ...args] : args);
  const root = join(prefix, "node_modules/@quil/connect");
  const pkg = JSON.parse(readFileSync(join(root,"package.json"), "utf8"));
  assert.equal(pkg.version, version);
  assert.equal(pkg.private, origin ? undefined : true);
  assert.equal(existsSync(join(root, "dist/index.html")), !origin);
  assert.ok(existsSync(join(root,"THIRD-PARTY.txt")));
  const cli = join(root, pkg.bin["quil-connect"]);
  const run = (...args) => execFileSync(process.execPath, [cli, ...args], {
    cwd: prefix, encoding:"utf8", timeout:15000, stdio:"pipe"
  }).trim();
  assert.equal(run("--version"), version);
  writeFileSync(join(prefix, "package.json"),JSON.stringify({private:true,scripts:{dev:"vite"},dependencies:{vite:"*",react:"*"}}));
  const doctor = spawnSync(process.execPath, [cli, "--doctor", ...(origin ? ["--studio="+origin] : [])],
    {cwd:prefix, encoding:"utf8", timeout:15000});
  assert.equal(doctor.status, 0);
  assert.match(doctor.stderr, /dev script declared/);
  if (origin) {
    assert.throws(() => run("--local","--doctor"), error => error.status === 1 && /pinned|option|origin/i.test(error.stderr));
  }
  const record = {version,sha256,origin:origin||"local",node:process.version,platform:process.platform,arch:process.arch};
  console.log(JSON.stringify(record));
  if (process.env.QUIL_PACKAGE_BROWSER === "1") {
    execFileSync(process.execPath, ["--test","tests/connect-browser.mjs"], {
      stdio:"inherit", env:{...process.env, QUIL_TEST_CLI:cli, QUIL_TEST_STUDIO:origin}
    });
  }
} finally {
  rmSync(prefix,{recursive:true,force:true,maxRetries:4});
}

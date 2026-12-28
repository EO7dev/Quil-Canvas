import { pathToFileURL } from "node:url";
import { request } from "node:http";
import { test } from "node:test";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import {
  mkdtemp,
  writeFile,
  readFile,
  readdir,
  rename,
  mkdir,
  rm,
} from "node:fs/promises";
import { chromium } from "playwright-core";
import { startLocal } from "../runtime/local.mjs";
import { discoverySession } from "../runtime/discovery.mjs";

async function fixture(t, studio) {
  const dir = await mkdtemp(resolve(".test-local-")),
    root = join(dir, "app");
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(root);
  await writeFile(
    join(root, "package.json"),
    JSON.stringify({
      name: "fixture",
      scripts: { dev: "touch SHOULD_NEVER_RUN" },
      dependencies: { react: "19", vite: "8" },
    }),
  );
  await writeFile(join(root, "yarn.lock"), "");
  await writeFile(
    join(root, "main.jsx"),
    "export function Card(){return <article>private body</article>}",
  );
  let clock = 0;
  const runtime = await startLocal(root, { studio, now: () => clock });
  t.after(() => runtime.stop());
  const url = new URL(runtime.url);
  const [port, secret] = url.hash.slice(6).split(".");
  const rpc = "http://127.0.0.1:" + port + "/rpc";
  const send = (args, key = secret, headers = {}) =>
    fetch(rpc, {
      method: "POST",
      headers: {
        Origin: url.origin,
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
        "X-Quil-Version": "0.11",
        ...headers,
      },
      body: typeof args === "string" ? args : JSON.stringify(args),
    });
  return {
    root,
    runtime,
    url,
    rpc,
    send,
    advance(ms) {
      clock += ms;
    },
  };
}
test("pair once, reject foreign senders, malformed or oversized bodies, wrong credentials and versions", async (t) => {
  const { send, advance, rpc } = await fixture(t);
  const status = await new Promise((resolve, reject) => {
    const req = request(
      new URL("/", rpc),
      { headers: { Host: "unexpected.example" } },
      (res) => {
        res.resume();
        resolve(res.statusCode);
      },
    );
    req.on("error", reject);
    req.end();
  });
  assert.equal(status, 403);
  for (const [headers, status] of [
    [{ Origin: "https://other.invalid" }, 403],
    [{ Origin: "null" }, 403],
    [{ "X-Quil-Version": "0.3" }, 400],
    [{ "Content-Type": "text/plain" }, 400],
  ])
    assert.equal((await send(["pair"], undefined, headers)).status, status);
  assert.equal((await send(["pair"], "wrong")).status, 401);
  assert.equal((await send(["choose"])).status, 401);
  for (const bad of ["{", {}, ["pair", {}], ["a".repeat(4096)]])
    assert.equal((await send(bad)).status, 400);
  const { token } = await (await send(["pair"])).json();
  assert.match(token, /^[0-9a-f]{64}$/);
  assert.equal((await send(["pair"])).status, 401);
  assert.equal((await send(["changes"])).status, 401);
  advance(900001);
  assert.equal((await send(["changes"], token)).status, 401);
});
test("only an explicit HTTPS origin can pair remotely, link expires before use", async (t) => {
  const { root, send, rpc, advance } = await fixture(
    t,
    "https://studio.example",
  );
  for (const bad of [
    "http://studio.example",
    "https://studio.example/path",
    "https://someone@studio.example",
  ])
    await assert.rejects(startLocal(root, { studio: bad }));
  assert.equal(
    (await send(["pair"], undefined, { Origin: new URL(rpc).origin })).status,
    403,
  );
  const allowed = await fetch(rpc, {
    method: "OPTIONS",
    headers: { Origin: "https://studio.example" },
  });
  assert.equal(
    allowed.headers.get("access-control-allow-origin"),
    "https://studio.example",
  );
  advance(300001);
  assert.equal((await send(["pair"])).status, 401);
});
test("scope to the CLI root, reject stale IDs and replaced folders, return metadata only", async (t) => {
  const { root, send } = await fixture(t);
  const { token } = await (await send(["pair"])).json();
  const call = async (...a) => (await send(a, token)).json();
  for (const args of [
    ["choose", ".."],
    ["read", "main.jsx"],
    ["open"],
    ["close", "extra"],
    ["execute"],
    ["select", "foreign", "npm"],
  ])
    assert.equal((await call(...args)).error.code, "INVALID_INPUT");
  const [{ id }] = (await call("choose")).value;
  assert.equal((await call("select", id, "bad")).error.code, "INVALID_INPUT");
  const result = await call("select", id, "yarn");
  assert.equal(result.value.components.length, 1);
  assert.ok(!JSON.stringify(result).includes(root));
  assert.ok(!JSON.stringify(result).includes("private body"));
  assert.equal((await call("close")).ok, true);
  const [next] = (await call("choose")).value;
  assert.notEqual(id, next.id);
  assert.equal((await call("rescan", id)).ok, false);
  assert.equal((await call("select", id, "yarn")).ok, false);
  await rename(root, root + "-old");
  await mkdir(root);
  await writeFile(join(root, "package.json"), '{"name":"replacement"}');
  assert.equal((await call("choose")).error.code, "OUTSIDE_ROOT");
});
test("concurrent requests and shutdown during a pending folder choice fail closed", async (t) => {
  const { root } = await fixture(t);
  const gate = Promise.withResolvers();
  const session = discoverySession({
    chooseFolder: () => gate.promise,
    changed: () => {},
  });
  const pending = session.handle("choose");
  assert.equal((await session.handle("choose")).error.code, "BUSY");
  await session.close();
  gate.resolve(root);
  assert.equal((await pending).ok, false);
  assert.equal((await session.handle("choose")).error.code, "OUTSIDE_ROOT");
});
test("browser pairs, inspects, recovers from connection loss and rescans without launching", async (t) => {
  const { root, url, runtime } = await fixture(t);
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(7500);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url.href);
  assert.equal(new URL(page.url()).hash, "");
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Open project").click();
  await button("Inspect yarn").click();
  await page.getByText(/1 file · 1 component/).waitFor();
  await page.route("**/rpc", (route) => {
    if (route.request().postDataJSON()[0] === "rescan")
      return route.fulfill({ json: { ok: true, value: { files: 999 } } });
    return route.continue();
  });
  await button("Rescan").click();
  await page
    .getByRole("dialog", { name: "Project discovery" })
    .getByText(/Local connection lost/)
    .waitFor();
  await page.getByText(/1 file · 1 component/).waitFor();
  await page.unroute("**/rpc");
  await button("Rescan").click();
  await page.getByText(/Files changed/).waitFor({ state: "hidden" });
  await writeFile(
    join(root, "extra.tsx"),
    "export function Extra(){return null}",
  );
  await page.getByText(/Files changed/).waitFor();
  await button("Rescan").click();
  await page.getByText(/2 files · 2 component/).waitFor();
  await page.context().setOffline(true);
  await page
    .getByRole("dialog", { name: "Project discovery" })
    .getByText(/Local connection lost/)
    .waitFor();
  await page.context().setOffline(false);
  await page
    .getByRole("dialog", { name: "Project discovery" })
    .getByText(/Local connection lost/)
    .waitFor({ state: "hidden" });
  await button("Rescan").click();
  await page.getByText(/Files changed/).waitFor({ state: "hidden" });
  await button("Close").click();
  await button("Open project").waitFor();
  // The cards example now has a dedicated route, separate from paired projects.
  const cards = await browser.newPage();
  await cards.goto(pathToFileURL("dist/index.html").href + "?cards");
  await cards.getByText("Session only", { exact: true }).waitFor();
  await cards.locator("button[title=end]").click();
  assert.equal(
    await cards
      .frameLocator("iframe")
      .locator("#operating")
      .evaluate((e) => e.offsetLeft),
    58,
  );
  await cards.close();
  assert.deepEqual((await readdir(root)).sort(), [
    "extra.tsx",
    "main.jsx",
    "package.json",
    "yarn.lock",
  ]);
  assert.match(await readFile(join(root, "main.jsx"), "utf8"), /private body/);
  const replay = await browser.newPage();
  await replay.goto(url.href);
  await replay.getByText(/Open a fresh link/).waitFor({ timeout: 4000 });
  await button("Open project").click();
  await button("Inspect yarn").click();
  await page.getByText(/2 files · 2 component/).waitFor();
  await page.route("**/rpc", (route) =>
    route.request().postDataJSON()[0] === "rescan"
      ? route.abort()
      : route.continue(),
  );
  await button("Rescan").click();
  await page
    .getByRole("dialog", { name: "Project discovery" })
    .getByText(/Local connection lost/)
    .waitFor();
  await runtime.stop();
  await button("Dismiss").waitFor();
  await page
    .getByRole("dialog", { name: "Project discovery" })
    .getByText(/Local connection lost/)
    .waitFor();
  await button("Dismiss").click();
  await button("Connection lost").waitFor();
  assert.deepEqual(errors, []);
});

test("a separately served studio can pair and inspect via the selected HTTPS origin", async (t) => {
  const { url } = await fixture(t, "https://studio.example");
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);

  // Serve only the built HTML through a fixture. All RPCs use the real local server.
  await page.route("https://studio.example/**", (route) =>
    route.fulfill({ path: "dist/index.html", contentType: "text/html" }),
  );
  await page.context().grantPermissions([], { origin: url.origin });
  await page.goto(url.href);
  await page.getByText(/Open a fresh link/).waitFor();
  assert.equal(new URL(page.url()).hash, "");
  await page
    .context()
    .grantPermissions(["local-network-access"], { origin: url.origin });
  await page.goto(url.href);
  await page.getByRole("button", { name: "Open project" }).click();
  await page.getByRole("button", { name: "Inspect yarn" }).click();
  await page.getByText(/1 file · 1 component/).waitFor();
  await page.getByRole("button", { name: "Close", exact: true }).click();
});

test("Code RPC requires a paired local studio, wire 0.12 and the live preview session", async (t) => {
  for (const studio of [undefined, "https://studio.example"]) {
    const { send } = await fixture(t, studio);
    const wire = { "X-Quil-Version": "0.12" };
    const { token, code } = await (
      await send(["pair"], undefined, wire)
    ).json();
    assert.equal(code, studio ? undefined : "session-v1");
    const request = ["code", crypto.randomUUID(), "list"];
    assert.equal((await send(request, "wrong", wire)).status, 401);
    assert.equal((await send(request, token)).status, 403);
    assert.equal((await send(request, token, wire)).status, 403);
    assert.equal(
      (await send(["code", null, "../main.jsx"], token, wire)).status,
      403,
    );
  }
});

// Optional Linux acceptance lane. Only provision fresh local clusters.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";
import {
  mkdtemp,
  cp,
  readFile,
  writeFile,
  symlink,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { studio } from "./live-support.mjs";
import { nextServices } from "../runtime/next-services.mjs";
import { setTimeout as wait } from "node:timers/promises";
import { createServer } from "node:net";
async function port() {
  const s = createServer().listen(0, "127.0.0.1");
  await once(s, "listening");
  const p = s.address().port;
  await new Promise((r) => s.close(r));
  return p;
}
test(
  process.env.QUIL_GLOBALS_AUTH_ONLY === "1" ? "Globals · real Auth.js and TLS PostgreSQL, private route preview, save and undo" : "TLS database, real Auth.js, original fonts, protected edit and undo",
  { timeout: 420000 },
  async (t) => {
    const src = resolve(process.env.QUIL_DASHBOARD),
      bin = resolve(process.env.QUIL_PG_BIN);
    const req = createRequire(join(src, "package.json")),
      bcrypt = req("bcrypt"),
      postgres = req("postgres");
    const root = await mkdtemp(join(tmpdir(), "quil-full-")),
      data = join(root, "cluster"),
      dbport = await port();
    const cleanup = [];
    t.after(async () => {
      try {
        for (const fn of cleanup.reverse()) await fn();
      } finally {
        await rm(root, { force: true, recursive: true, maxRetries: 4 });
      }
    });
    const run = (name, ...args) =>
      execFileSync(join(bin, name), args, { stdio: "ignore" });
    const password = randomUUID(),
      login = randomUUID(),
      pw = join(root, "pw");
    await writeFile(pw, password, { mode: 0o600 });
    run(
      "initdb",
      "-D",
      data,
      "-U",
      "postgres",
      "--auth-local=trust",
      "--auth-host=scram-sha-256",
      "--pwfile=" + pw,
      "--locale=C",
      "-E",
      "UTF8",
    );
    execFileSync(
      "openssl",
      [
        "req",
        "-new",
        "-x509",
        "-days",
        "1",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-keyout",
        join(data, "server.key"),
        "-out",
        join(data, "server.crt"),
        "-subj",
        "/CN=localhost",
      ],
      { stdio: "ignore" },
    );
    run(
      "pg_ctl",
      "-D",
      data,
      "-l",
      join(root, "log"),
      "-o",
      "-p " + dbport + " -h 127.0.0.1 -c unix_socket_directories='' -c ssl=on",
      "start",
    );
    cleanup.push(() => run("pg_ctl", "-D", data, "stop", "-m", "fast"));
    const url =
      "postgres://postgres:" + password + "@127.0.0.1:" + dbport + "/postgres";
    const sql = postgres(url, { ssl: "require" });
    cleanup.push(() => sql.end({ timeout: 1 }));
    assert.equal(
      (await sql`select ssl from pg_stat_ssl where pid=pg_backend_pid()`)[0]
        .ssl,
      true,
    );
    const hash = await bcrypt.hash(login, 6);
    assert.ok(await bcrypt.compare(login, hash));
    const id = randomUUID(),
      customer = randomUUID(),
      email = "design@example.test",
      route = "/dashboard/invoices/" + id + "/edit";
    await sql`create table users(id uuid primary key default gen_random_uuid(),name text,email text,password text)`;
    await sql`insert into users(name,email,password) values ('Preview',${email},${hash})`;
    await sql`create table customers(id uuid primary key,name text,email text,image_url text)`;
    await sql`insert into customers values (${customer},'Example',${email},'/customers/amy-burns.png')`;
    await sql`create table invoices(id uuid primary key default gen_random_uuid(),customer_id uuid,amount integer,status text,date date)`;
    await sql`insert into invoices values (${id},${customer},1200,'pending','2026-01-01')`;
    await sql`create table revenue(month text,revenue integer)`;
    const rows = async () =>
      JSON.stringify(
        await sql`select *,xmin::text as version from invoices order by id`,
      );
    const original = await rows();
    const roleKey = randomUUID();
    await sql.unsafe("CREATE ROLE preview LOGIN PASSWORD '" + roleKey + "'");
    await sql.unsafe("GRANT SELECT ON users,customers,revenue TO preview");
    await sql.unsafe(
      "GRANT SELECT,INSERT,UPDATE,DELETE ON invoices TO preview",
    );
    const serviceUrl =
      "postgres://preview:" + roleKey + "@127.0.0.1:" + dbport + "/postgres";
    const app = join(root, "app");
    for (const n of [
      "app",
      "public",
      "package.json",
      "auth.ts",
      "auth.config.ts",
      "proxy.ts",
      "next.config.ts",
      "tsconfig.json",
      "tailwind.config.ts",
      "postcss.config.js",
    ])
      await cp(join(src, n), join(app, n), { recursive: true });
    await cp(
      join(src, "node_modules/.package-lock.json"),
      join(app, "package-lock.json"),
    );
    await symlink(join(src, "node_modules"), join(app, "node_modules"), "dir");
    const pkg = JSON.parse(await readFile(join(app, "package.json")));
    pkg.scripts.dev = "next dev --webpack";
    await writeFile(join(app, "package.json"), JSON.stringify(pkg));
    const label = 'label[for="amount"]';
    async function signIn(frame) {
      await frame.locator("#email").fill(email);
      await frame.locator("#password").fill(login);
      await frame.getByRole("button", { name: /Log in/ }).click();
      await frame
        .locator(label)
        .waitFor({ timeout: 50000 })
        .catch(async (err) => {
          console.log(
            "sign-in failed",
            await frame
              .locator("body")
              .evaluate((e) => [location.pathname, e.innerText.slice(0, 150)]),
          );
          throw err;
        });
      assert.equal(await frame.locator("#amount").inputValue(), "12");
    }
    async function metrics(frame) {
      return frame.locator(label).evaluate(async (e) => {
        await document.fonts.ready;
        const faces = [...document.fonts]
          .filter((f) => f.status === "loaded")
          .map((f) => f.family);
        const css = getComputedStyle(e);
        const range = document.createRange();
        range.selectNodeContents(e);
        const r = e.getBoundingClientRect();
        return {
          faces,
          family: css.fontFamily,
          weight: css.fontWeight,
          lines: range.getClientRects().length,
          width: r.width,
          height: r.height,
          textWidth: range.getBoundingClientRect().width,
        };
      });
    }
    if(process.env.QUIL_GLOBALS_AUTH_ONLY==="1") {
      // Separate Globals-only acceptance lane. Use real app authentication and
      // database state; stub network fonts only in this disposable copy. This
      // does not replace the original font and native-app comparison lane.
      await writeFile(join(app,"app/ui/fonts.ts"),'export const inter={className:""},lusitana={className:""};');
      const cssFile=join(app,"app/ui/globals-test.css");
      const css=":root{--quil-test-brand:#635bff}.globals-control{color:var(--quil-test-brand)}.globals-protected{color:#008800}";
      await writeFile(cssFile,css);
      const layout=join(app,"app/layout.tsx");
      await writeFile(layout,'import "@/app/ui/globals-test.css";\n'+await readFile(layout,"utf8"));
      const privatePage=join(app,"app/dashboard/invoices/[id]/edit/page.tsx");
      await writeFile(privatePage,(await readFile(privatePage,"utf8")).replace("<main>",'<main><p className="globals-control">Shared style</p><p className="globals-protected">Protected style</p>'));
      await writeFile(join(app,"quil.next.json"),JSON.stringify({allowProxy:true,ephemeralAuthSecret:true}));
      const {page,live,frame,click,button,launch}=await studio({after:fn=>cleanup.push(fn)},app,{nextServices:nextServices({postgres:serviceUrl})});
      page.setDefaultTimeout(60000);
      await launch();
      const path=live.getByLabel("Local route");await path.fill(route);await path.press("Enter");
      await frame.locator("#email").waitFor();assert.equal(await frame.locator(".globals-control").count(),0);
      await frame.locator("#email").fill(email);await frame.locator("#password").fill("incorrect-password");await frame.getByRole("button",{name:/Log in/}).click();await frame.getByText(/Invalid credentials/i).waitFor();
      await frame.locator("#email").fill(email);await frame.locator("#password").fill(login);await frame.getByRole("button",{name:/Log in/}).click();
      await frame.getByRole("button",{name:"Sign Out"}).waitFor();await path.fill(route);await path.press("Enter");await frame.locator(label).waitFor();assert.equal(await frame.locator("#amount").inputValue(),"12");
      const colours=()=>frame.locator(".globals-control,.globals-protected").evaluateAll(els=>els.map(el=>getComputedStyle(el).color));
      assert.deepEqual(await colours(),["rgb(99, 91, 255)","rgb(0, 136, 0)"]);
      let posts=0;const host=await frame.locator(label).evaluate(()=>location.origin);
      page.on("request",r=>{if(r.url().startsWith(host+"/")&&r.method()==="POST"&&r.headers()["next-action"])posts++;});
      await button("Edit").click();await button("Globals").click();
      const panel=page.getByRole("dialog",{name:"Globals"});
      await panel.getByRole("searchbox").fill("--quil-test-brand");
      await panel.getByRole("button").filter({hasText:"--quil-test-brand"}).filter({hasText:":root"}).first().click();
      await panel.getByLabel(":root --quil-test-brand").fill("#a499ff");await panel.getByRole("button",{name:"Preview changes"}).click();
      await panel.getByText(/nodes changed/).waitFor();assert.deepEqual(await colours(),["rgb(164, 153, 255)","rgb(0, 136, 0)"]);assert.equal(await readFile(cssFile,"utf8"),css);
      await panel.getByRole("button",{name:"Apply globals"}).click();await panel.getByText(/Saved ·/).waitFor();
      console.log("Authenticated Globals receipt",await panel.getByRole("status").innerText());
      assert.equal(await readFile(cssFile,"utf8"),css.replace("#635bff","#a499ff"));
      const fresh=await page.context().browser().newPage();cleanup.push(()=>fresh.close());await fresh.goto(host+route);await fresh.locator("#email").waitFor();assert.equal(await fresh.locator(".globals-control").count(),0);
      await fresh.goto(host+"/login?callbackUrl="+encodeURIComponent(route));await fresh.locator("#email").fill(email);await fresh.locator("#password").fill(login);await fresh.getByRole("button",{name:/Log in/}).click();await fresh.getByRole("button",{name:"Sign Out"}).waitFor();await fresh.goto(host+route);await fresh.locator(label).waitFor();assert.equal(await fresh.locator(".globals-control").evaluate(el=>getComputedStyle(el).color),"rgb(164, 153, 255)");
      await panel.getByRole("button",{name:"Undo global"}).click();await panel.getByText(/Undone ·/).waitFor();assert.equal(await readFile(cssFile,"utf8"),css);
      await fresh.reload();await fresh.locator(".globals-control").waitFor();assert.equal(await fresh.locator(".globals-control").evaluate(el=>getComputedStyle(el).color),"rgb(99, 91, 255)");
      assert.equal(await rows(),original);assert.equal(posts,0);return;
    }
    if (process.env.QUIL_ISOLATED_REVIEW === "1") {
      const { visualReview } = await import("../scripts/visual-review.mjs");
      await writeFile(
        join(app, "quil.next.json"),
        JSON.stringify({ allowProxy: true, ephemeralAuthSecret: true }),
      );
      const review = visualReview(app);
      review.services = nextServices({ postgres: serviceUrl });
      assert.match((await review("status", [])).error, /isolated/);
      const file = join(app, "app/ui/invoices/edit-form.tsx");
      const before = await readFile(file, "utf8");
      await writeFile(
        file,
        before.replace("Choose an amount", "Invoice amount"),
      );
      await sql.unsafe("REVOKE CONNECT ON DATABASE postgres FROM PUBLIC");
      review.isolate = async (key) => {
        const db = key === "before" ? "baseline" : "candidate";
        const canary = randomUUID();
        await sql.unsafe("CREATE DATABASE " + db);
        await sql.unsafe("REVOKE CONNECT ON DATABASE " + db + " FROM PUBLIC");
        await sql.unsafe(
          "CREATE ROLE " + db + " LOGIN PASSWORD '" + canary + "'",
        );
        await sql.unsafe("GRANT CONNECT ON DATABASE " + db + " TO " + db);
        const admin = postgres(url.replace(/postgres$/, "" + db), {
          ssl: "require",
        });
        cleanup.push(() => admin.end({ timeout: 1 }));
        await admin`create table users(id uuid,name text,email text,password text)`;
        await admin`insert into users values (${customer},'Preview',${email},${hash})`;
        await admin`create table customers(id uuid,name text,email text,image_url text)`;
        await admin`insert into customers values (${customer},'Example',${email},'/customers/amy-burns.png')`;
        await admin`create table invoices(id uuid,customer_id uuid,amount integer,status text,date date)`;
        await admin`insert into invoices values (${id},${customer},1200,'pending','2026-01-01')`;
        await admin.unsafe("GRANT SELECT ON invoices,customers,users TO " + db);
        const endpoint =
          "postgres://" + db + ":" + canary + "@127.0.0.1:" + dbport + "/" + db;
        const reader = postgres(endpoint, { ssl: "require" });
        cleanup.push(() => reader.end({ timeout: 1 }));
        await assert.rejects(
          reader`delete from invoices`,
          (e) => e.code === "42501",
        );
        const subject = async () => ({
          role: "reader",
          account: email,
          record: id,
          route,
          seed: customer,
          revision: JSON.stringify(await reader`select * from invoices`),
        });
        return {
          isolation: db,
          readOnly: true,
          services: nextServices({ postgres: endpoint, network: true }),
          subject,
          async signIn(page, host) {
            await page.goto(
              host + "/login?callbackUrl=" + encodeURIComponent(route),
            );
            await signIn(page);
          },
          async observe(page) {
            const sample = await metrics(page);
            console.log("Observed", key, sample.faces);
            assert.match(sample.faces.join(), /inter/i);
            assert.match(sample.faces.join(), /lusitana/i);
            assert.equal(await page.locator("#amount").inputValue(), "12");
            assert.equal(
              await page.locator("#customer").inputValue(),
              customer,
            );
            assert.equal(
              (await page.locator(label).innerText()).trim(),
              key === "before" ? "Choose an amount" : "Invoice amount",
            );
            assert.ok(
              (await page.context().cookies()).some((c) =>
                c.name.includes("session-token"),
              ),
            );
            return subject();
          },
          async close() {
            await reader.end({ timeout: 1 });
            await admin.end({ timeout: 1 });
          },
        };
      };
      const status = await review("status", []);
      assert.ok(status.revision, status.error);
      const pair = await review(
        JSON.stringify({
          route,
          width: 768,
          id: "",
          approveNext: status.revision,
        }),
        [],
      );
      assert.ok(!pair.error, pair.error);
      assert.ok(
        pair.before.startsWith("iVBOR") && pair.after.startsWith("iVBOR"),
      );
      assert.ok(pair.before !== pair.after);
      assert.equal(await rows(), original);
      console.log("Two read-only protected captures verified");
      return;
    }
    const np = await port(),
      origin = "http://127.0.0.1:" + np;
    const native = spawn(
      process.execPath,
      [
        join(app, "node_modules/next/dist/bin/next"),
        "dev",
        "--webpack",
        "-H",
        "127.0.0.1",
        "-p",
        String(np),
      ],
      {
        cwd: app,
        env: {
          ...process.env,
          POSTGRES_URL: serviceUrl,
          AUTH_SECRET: randomUUID(),
          NEXT_TELEMETRY_DISABLED: "1",
        },
        stdio: "ignore",
        detached: true,
      },
    );
    const stopNative = async () => {
      if (native.exitCode === null && native.signalCode === null) {
        const done = once(native, "exit");
        process.kill(-native.pid, "SIGTERM");
        await done;
      }
    };
    cleanup.push(stopNative);
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM,
    });
    cleanup.push(() => browser.close());
    const control = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    control.setDefaultTimeout(85000);
    for (let i = 0; i < 100; i++) {
      try {
        await fetch(origin + "/login");
        break;
      } catch {
        await wait(150);
      }
    }
    console.log("native control");
    await control.goto(
      origin + "/login?callbackUrl=" + encodeURIComponent(route),
    );
    await signIn(control);
    const widths = [390, 768, 1440, 1280],
      reference = new Map();
    for (const width of widths) {
      await control.setViewportSize({ width, height: 900 });
      const sample = await metrics(control);
      assert.match(sample.faces.join(), /inter/i);
      assert.match(sample.faces.join(), /lusitana/i);
      assert.deepEqual(await metrics(control), sample);
      reference.set(width, sample);
    }
    await stopNative();
    await browser.close();
    for (const n of [".next", "next-env.d.ts", "AGENTS.md"])
      await rm(join(app, n), { recursive: true, force: true });
    await cp(join(src, "tsconfig.json"), join(app, "tsconfig.json"));
    await writeFile(
      join(app, "quil.next.json"),
      JSON.stringify({ allowProxy: true, ephemeralAuthSecret: true }),
    );
    const events = [];
    const { page, live, frame, click, button, launch, runtime } = await studio(
      { after: (fn) => cleanup.push(fn) },
      app,
      {
        nextServices: nextServices({ postgres: serviceUrl, network: true }),
        trace: (e) => events.push(e),
      },
    );
    page.setDefaultTimeout(85000);
    let exposed = false,
      assets = 0;
    const audits = [];
    page.on("response", (r) => {
      if (
        !["script", "document", "stylesheet"].includes(
          r.request().resourceType(),
        ) &&
        !r.url().endsWith("/rpc")
      )
        return;
      audits.push(
        r
          .body()
          .then((bytes) => {
            assets++;
            if (bytes.includes(roleKey)) exposed = true;
          })
          .catch(() => {}),
      );
    });
    await button("Review dev").waitFor();
    await runtime.agent("connect");
    await launch();
    const path = live.getByLabel("Local route");
    await path.fill("/login?callbackUrl=" + route);
    await path.press("Enter");
    console.log("Quil login");
    await frame.locator("#email").fill(email);
    await frame.locator("#password").fill("incorrect-password");
    await frame.getByRole("button", { name: /Log in/ }).click();
    await frame.getByText(/Invalid credentials/i).waitFor();
    assert.equal(await frame.locator(label).count(), 0);
    await signIn(frame);
    for (const width of widths) {
      const input = live.getByLabel("Viewport width");
      await input.fill(String(width));
      await input.blur();
      await frame.locator(label).evaluate(async (e, w) => {
        for (let i = 0; i < 150 && innerWidth !== w; i++)
          await new Promise(requestAnimationFrame);
        if (innerWidth !== w) throw Error("Wrong viewport");
      }, width);
      const actual = await metrics(frame),
        expected = reference.get(width);
      console.log("Quil fonts", width, actual);
      assert.match(actual.faces.join(), /inter/i);
      assert.match(actual.faces.join(), /lusitana/i);
      for (const k of ["family", "weight", "lines"])
        assert.equal(actual[k], expected[k]);
      for (const k of ["width", "height", "textWidth"])
        assert.ok(Math.abs(actual[k] - expected[k]) <= 1);
    }
    assert.ok(!JSON.stringify(events).includes(roleKey));
    assert.ok(!(await page.locator("body").innerText()).includes(roleKey));
    assert.equal(await rows(), original);
    await live.getByText("Live", { exact: true }).waitFor();
    const file = join(app, "app/ui/invoices/edit-form.tsx"),
      before = await readFile(file, "utf8");
    await live.getByRole("button", { name: "Edit", exact: true }).click();
    let posts = 0;
    const host = await frame.locator(label).evaluate(() => location.origin);
    page.on("request", (r) => {
      if (
        r.url().startsWith(host + "/") &&
        r.method() === "POST" &&
        r.headers()["next-action"]
      )
        posts++;
    });
    await frame
      .getByRole("button", { name: "Edit Invoice", exact: true })
      .click();
    await frame.locator(label).click();
    await live
      .getByRole("navigation", { name: "Element hierarchy" })
      .locator("strong")
      .filter({ hasText: /^label$/ })
      .waitFor();
    assert.equal(posts, 0);
    assert.equal(await rows(), original);
    await live.getByLabel("Size property").selectOption("text");
    await click("Adjust text live");
    const panel = live.getByRole("region", { name: "Live text adjustment" });

    await panel
      .getByRole("button", { name: /This instance|Across the product/ })
      .first()
      .click();
    await panel.getByLabel("Live text value").fill("Invoice amount");
    assert.equal(await readFile(file, "utf8"), before);
    await click("Apply text");
    await live
      .getByText(/Saved text · Live value matches/)
      .first()
      .waitFor();
    assert.equal(
      await readFile(file, "utf8"),
      before.replace("Choose an amount", "Invoice amount"),
    );
    const fresh = await page.context().browser().newPage();
    await fresh.goto(host + route);
    await fresh.locator("#email").waitFor();
    assert.equal(await fresh.locator(label).count(), 0);
    await fresh.goto(host + "/login?callbackUrl=" + encodeURIComponent(route));
    await signIn(fresh);
    assert.equal(
      (await fresh.locator(label).innerText()).trim(),
      "Invoice amount",
    );
    await fresh.context().clearCookies();
    await fresh.goto(host + route);
    await fresh.locator("#email").waitFor();
    assert.equal(await fresh.locator(label).count(), 0);
    await fresh.close();
    await click("Undo text adjustment");
    await live
      .getByText(/text undone · Live value matches/i)
      .first()
      .waitFor();
    assert.equal(await readFile(file, "utf8"), before);
    assert.equal(await rows(), original);
    assert.equal(posts, 0);
    console.log("verified undo, testing submission");
    if (await button("Interact").isVisible()) await click("Interact");
    await button("Edit").waitFor();
    const go = async (pathName) => {
      await path.fill(pathName);
      await path.press("Enter");
    };
    await go("/dashboard/invoices/create");
    const create = frame.getByRole("button", {
      name: "Create Invoice",
      exact: true,
    });
    console.log("submitting create");
    await create.click();
    await frame
      .getByText("Missing Fields. Failed to Create Invoice.")
      .waitFor();
    assert.equal(await rows(), original);
    await frame.locator("#customer").selectOption(customer);
    await frame.locator("#amount").fill("37");
    await frame.locator("#pending").check();
    console.log("submitting create");
    await create.click();
    async function dbCheck(check) {
      for (let i = 0; i < 120; i++) {
        const v = JSON.parse(await rows());
        if (check(v)) return v;
        await wait(250);
      }
      throw Error("Unexpected invoice data");
    }
    const created = (
      await dbCheck(
        (v) => v.length === 2 && v.some((row) => row.amount === 3700),
      )
    ).find((row) => row.id !== id);
    await frame.locator("h1").filter({ hasText: "Invoices" }).waitFor();
    console.log("created once");
    await go("/dashboard/invoices/" + created.id + "/edit");
    await frame.locator("#amount").fill("51");
    await frame
      .getByRole("button", { name: "Edit Invoice", exact: true })
      .click();
    await dbCheck(
      (v) =>
        v.length === 2 &&
        v.some((row) => row.id === created.id && row.amount === 5100),
    );
    console.log("updated once");
    const row = frame
      .locator("tr")
      .filter({ has: frame.locator('a[href$="/' + created.id + '/edit"]') });
    await row.getByRole("button", { name: "Delete" }).click();
    await dbCheck((v) => v.length === 1);
    assert.equal(await rows(), original);
    console.log("deleted");
    await frame.getByRole("button", { name: "Sign Out" }).click();
    await frame.getByRole("link", { name: "Log in" }).waitFor();
    await go(route);
    await frame.locator("#email").waitFor();
    assert.equal(await frame.locator(label).count(), 0);
    await click("Stop preview");
    await live.waitFor({ state: "detached" });
    await Promise.all(audits);
    assert.ok(assets > 0);
    assert.equal(exposed, false);
    console.log(
      "response bodies scanned",
      assets,
      events.map((e) => e.stage),
    );
  },
);

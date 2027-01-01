import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, symlink, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { launch, verify } from "../scripts/agent-preview.mjs";
import { visualReview, snapshot } from "../scripts/visual-review.mjs";
import { clean } from "../scripts/agent-files.mjs";

async function project(t, bundler) {
  const root = await mkdtemp(join(tmpdir(), "quil-nx-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await symlink(
    resolve(process.env.QUIL_NEXT_MODULES ?? "node_modules"),
    join(root, "node_modules"),
    "junction",
  );
  async function write(file, data) {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), data);
  }
  await write(
    "package.json",
    JSON.stringify({
      name: "workflow",
      dependencies: { next: "16", react: "19", "react-dom": "19" },
      scripts: { dev: "next dev --" + bundler },
    }),
  );
  await write(
    "app/layout.jsx",
    "export default function Layout({children}){return <html><body><header>Shell</header>{children}</body></html>}",
  );
  await write(
    "app/page.jsx",
    "export default function Home(){return <main>Original</main>}",
  );
  return { root, write };
}
for (const bundler of ["turbopack", "webpack"])
  test(
    bundler +
      " · agent draft, request guard, API, streamed dynamic route and server action",
    { timeout: 125000 },
    async (t) => {
      const { root, write } = await project(t, bundler);
      await write(
        "quil.next.json",
        JSON.stringify({
          allowProxy: true,
          publicEnv: { NEXT_PUBLIC_LABEL: "Preview" },
        }),
      );
      await write(
        "proxy.js",
        'import {NextResponse} from "next/server";export function proxy(req){return NextResponse.redirect(new URL("/",req.url))} export const config={matcher:"/private"}',
      );
      await write(
        "app/api/check/route.js",
        "export function GET(){return Response.json({label:process.env.NEXT_PUBLIC_LABEL,private:!!process.env.QUIL_NX_SENTINEL})}",
      );
      await write(
        "app/(orders)/orders/[id]/loading.jsx",
        "export default function Loading(){return <aside>Loading order</aside>}",
      );
      await write(
        "app/(orders)/orders/[id]/page.jsx",
        `
    import {cookies} from "next/headers";
    import {redirect} from "next/navigation";
    export default async function Order({params}){
      const {id}=await params;
      await new Promise(r=>setTimeout(r,1000));
      async function save(){"use server"; (await cookies()).set("saved","yes"); redirect("/");}
      return <main><article>Order {id}</article><form action={save}><button>Save</button></form></main>
    }`,
      );
      process.env.QUIL_NX_SENTINEL = "synthetic";
      t.after(() => {
        delete process.env.QUIL_NX_SENTINEL;
      });
      const draft = await launch(root, snapshot(root), "http://127.0.0.1:4200");
      t.after(async () => {
        try {
          await draft.close();
        } finally {
          clean(draft.base);
        }
      });
      const browser = await chromium.launch({
        executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
      });
      t.after(() => browser.close());
      const page = await browser.newPage();
      const api = await page.request.get(draft.url + "/api/check");
      assert.deepEqual(await api.json(), { label: "Preview", private: false });
      await assert.rejects(
        verify(draft.url, { route: "/private", states: [] }, 390),
        /Check failed/,
      );
      const response = await page.goto(draft.url + "/orders/42", {
        waitUntil: "commit",
      });
      assert.equal(response.status(), 200);
      await page.getByText("Loading order").waitFor();
      await page.getByText("Order 42").waitFor();
      assert.equal(await page.locator("header").innerText(), "Shell");
      await page.getByText("Save", { exact: true }).click();
      await page.getByText("Original", { exact: true }).waitFor();
      assert.ok(
        (await page.context().cookies()).some(
          (c) => c.name === "saved" && c.value === "yes",
        ),
      );
      assert.equal(
        (await page.request.get(draft.url + "/missing")).status(),
        404,
      );
    },
  );
test(
  "Next visual comparison requires fresh approval and independently renders both versions",
  { timeout: 120000 },
  async (t) => {
    const { root, write } = await project(t, "turbopack");
    await write("next.config.js",'module.exports={basePath:"/docs",trailingSlash:true}');
    const compare = visualReview(root),
      status = await compare("status", []);
    assert.equal(status.next, true);
    await write(
      "app/page.jsx",
      "export default function Home(){return <main>Revised</main>}",
    );
    const run = (approveNext) =>
      compare(
        JSON.stringify({ route: "/", width: 390, id: "", approveNext }),
        [],
      );
    assert.ok((await run()).error);
    assert.ok((await run(status.revision)).error);
    const pair = await run((await compare("status", [])).revision);
    assert.ok(!pair.error, pair.error);
    for (const png of [pair.before, pair.after])
      assert.ok(png.startsWith("iVBOR"));
    assert.notEqual(pair.before, pair.after);
    compare.services={database:true};
    assert.match((await compare("status",[])).error,/isolated/);
  },
);

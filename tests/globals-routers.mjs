import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, symlink, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fixture, studio } from "./live-support.mjs";
for (const router of ["pages", "app"])
  for (const bundler of ["webpack", "turbopack"]) {
    test(
      "Globals · " + router + " · " + bundler,
      { skip: !process.env.QUIL_NEXT_MODULES, timeout: 120000 },
      async (t) => {
        const f = await fixture(t, { missing: true });
        await symlink(
          resolve(process.env.QUIL_NEXT_MODULES),
          join(f.root, "node_modules"),
          "dir",
        );
        await f.write(
          "package.json",
          JSON.stringify({
            ...JSON.parse(f.pkg),
            scripts: { dev: "next dev --" + bundler },
            dependencies: { next: "*", react: "*", "react-dom": "*" },
          }),
        );
        await mkdir(join(f.root, router));
        const css =
          ":root{--type-size:16px} .sample{font-size:var(--type-size)}.sample.keep{font-size:16px}";
        await f.write(router + "/theme.css", css);
        if (router === "pages")
          await f.write(
            "pages/_app.jsx",
            'import "./theme.css";export default function App({Component,pageProps}){return <Component {...pageProps}/>;}',
          );
        else
          await f.write(
            "app/layout.jsx",
            'import "./theme.css";export default function Layout({children}){return <html><body>{children}</body></html>}',
          );
        await f.write(
          router === "app" ? "app/page.jsx" : "pages/index.jsx",
          'export default function Home(){return <main><p className="sample">Article</p><p className="sample keep">Caption</p></main>}',
        );
        const { page, frame, launch, click } = await studio(t, f.root);
        page.setDefaultTimeout(55000);
        try {
          await launch();
          await frame.locator(".sample.keep").waitFor();
          await click("Edit");
          await click("Globals");
          const panel = page.getByRole("dialog", { name: "Globals" });
          await panel.getByLabel("Category").selectOption("All");
          await panel
            .getByRole("button")
            .filter({ hasText: "--type-size" })
            .filter({ hasText: ":root" })
            .click();
          await panel.getByLabel(":root --type-size").fill("21px");
          await click("Preview changes");
          page.setDefaultTimeout(10000);
          await panel.getByText(/nodes changed/).waitFor();
          const sizes = () =>
            frame
              .locator(".sample")
              .evaluateAll((els) =>
                els.map((el) => getComputedStyle(el).fontSize),
              );
          assert.deepEqual(await sizes(), ["21px", "16px"]);
          await page.keyboard.press("Escape");
          await panel.getByText("Preview changes").waitFor();
          assert.deepEqual(await sizes(), ["16px", "16px"]);
          assert.equal(
            await readFile(join(f.root, router, "theme.css"), "utf8"),
            css,
          );
        } catch (e) {
          console.log((await page.locator("body").innerText()).slice(0, 520));
          throw e;
        }
      },
    );
  }

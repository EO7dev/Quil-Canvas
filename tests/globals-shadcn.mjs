import test from "node:test";
import assert from "node:assert/strict";
import {
  cp,
  readFile,
  writeFile,
  symlink,
  mkdtemp,
  rm,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { studio } from "./live-support.mjs";
import { extract, inventory } from "../runtime/globals.mjs";
test(
  "shadcn-admin · theme variants and v4 aliases in Studio",
  { skip: !process.env.QUIL_SHADCN_ADMIN, timeout: 160000 },
  async (t) => {
    const from = resolve(process.env.QUIL_SHADCN_ADMIN);
    const root = await mkdtemp(join(tmpdir(), "quil-shadcn-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    for (const path of [
      "index.html",
      "src",
      "public",
      "tsconfig.json",
      "tsconfig.app.json",
      "tsconfig.node.json",
      "vite.config.ts",
      "components.json",
      "package-lock.json",
    ])
      await cp(join(from, path), join(root, path), { recursive: true });
    // Keep the repository's generated routes fixed. Regeneration during launch
    // changes the editor revision before any Globals request.
    const config = join(root, "vite.config.ts");
    await writeFile(
      config,
      (await readFile(config, "utf8")).replace(
        /    tanstackRouter\(\{[\s\S]*?\}\),/,
        "",
      ),
    );
    const manifest = JSON.parse(
      await readFile(join(from, "package.json"), "utf8"),
    );
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({ ...manifest, packageManager: "npm@11" }),
    );
    await symlink(
      join(from, "node_modules"),
      join(root, "node_modules"),
      "junction",
    );
    const text = await readFile(join(root, "src/styles/theme.css"), "utf8");
    const data = inventory(extract("src/styles/theme.css", text));
    assert.equal(data.filter((r) => r.name === "--primary").length, 2);
    assert.ok(data.find((r) => r.name === "--primary").impact.count);
    const { page, launch, click, frame, live } = await studio(t, root);
    page.setDefaultTimeout(40000);
    try {
      await launch();
      await click("Globals");
      const panel = page.getByRole("dialog", { name: "Globals" });
      await panel.getByLabel("Category").selectOption("Themes");
      await panel.getByRole("searchbox").fill("--primary");
      for (const scope of [":root", ".dark"])
        await panel
          .getByRole("button")
          .filter({ hasText: scope })
          .first()
          .waitFor();
      await panel.getByLabel("Category").selectOption("Typography");
      await panel.getByRole("searchbox").fill("");
      await panel.getByLabel("Evidence").selectOption("Observed");
      await panel
        .getByRole("button")
        .filter({ hasText: "font-size" })
        .first()
        .waitFor();
      assert.equal(await readFile(join(root,"src/styles/theme.css"),"utf8"),text);
      if(process.env.QUIL_SHADCN_WRITE==="1"){
        await click("Close");const route=live.getByLabel("Local route");await route.fill("/sign-in");await route.press("Enter");
        const signIn=frame.getByRole("button",{name:/^Sign in$/i});await signIn.waitFor();
        const prior=await signIn.evaluate(el=>getComputedStyle(el).backgroundColor);
        await click("Edit");await click("Globals");
        await panel.getByRole("searchbox").fill("--primary");
        await panel.getByRole("button").filter({hasText:"--primary"}).filter({hasText:":root"}).first().click();
        await panel.getByLabel(":root --primary").fill("oklch(0.6 0.15 265)");
        await click("Preview changes");await panel.getByText(/nodes changed/).waitFor();
        const reviewed=await signIn.evaluate(el=>getComputedStyle(el).backgroundColor);
        assert.notEqual(reviewed,prior);
        assert.equal(await readFile(join(root,"src/styles/theme.css"),"utf8"),text);
        const render=async expected=>{
          const deadline=Date.now()+15000;
          while(Date.now()<deadline){
            try{if(await signIn.evaluate(el=>getComputedStyle(el).backgroundColor)===expected)return;}catch(error){if(Date.now()>=deadline)throw error;}
            await new Promise(done=>setTimeout(done,100));
          }
          assert.equal(await signIn.evaluate(el=>getComputedStyle(el).backgroundColor),expected);
        };
        await click("Apply globals");await panel.getByText(/Saved ·/).waitFor();assert.equal(await readFile(join(root,"src/styles/theme.css"),"utf8"),text.replace(/--primary: oklch\([^)]*\);/,"--primary: oklch(0.6 0.15 265);"));
        await render(reviewed);
        await click("Undo global");await panel.getByText(/Undone ·/).waitFor();assert.equal(await readFile(join(root,"src/styles/theme.css"),"utf8"),text);
        await render(prior);
      }
    } catch (e) {
      console.log((await page.locator("body").innerText()).slice(0, 800));
      throw e;
    }
  },
);

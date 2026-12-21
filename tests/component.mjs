import { createServer } from "vite";
import tailwind from "@tailwindcss/vite";
import { createMapper } from "../src/engine/mapping/index.ts";
import { ok } from "./shared-preview.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { scopedEdits } from "../desktop/scoped.mjs";
import { componentResolver } from "../desktop/component.mjs";
import { scopedControls } from "../desktop/scoped-controls.mjs";
import { revision } from "../desktop/transaction.mjs";
import { askScope } from "../src/editor/scope-dialog.mjs";
import { bindSharedWidth } from "../src/editor/shared-width.mjs";
import { matrix, materialize, theme } from "./shared-preview.mjs";
import { openPreview } from "./preview.mjs";
const extra = {
  "app.css": theme.replace(
    '@source "./main.jsx";',
    '@source "./main.jsx";\n@source "./other.jsx";',
  ),
  "other.jsx":
    'import React from "react";export function Card(){return <article id="other" className="w-64 md:w-80 lg:w-96">Other</article>}',
};
const original = `import React from "react"
import {createRoot} from "react-dom/client"
import {Card as Other} from "./other.jsx"
import {clsx} from "clsx"
import {twMerge} from "tailwind-merge"
import {cva} from "class-variance-authority"
import "./app.css"
const cn=(...args)=>twMerge(clsx(...args))
const recipe=cva("w-64 lg:w-96",{variants:{density:{normal:"p-0"}}})
function Card(p){
 const defaultWidth="md:w-80"
 const active=p.width && p.width!=="inherit"?p.width:p.page && p.page!=="inherit"?p.page:defaultWidth
 return <article id={p.id} className={cn(recipe({density:"normal"}),active)}>Balance {25*4}</article>
}
function Billing(){
 const pageWidth="inherit"
 const nodes=[<Card key="b1" id="b1" width="inherit" page={pageWidth}/>,<Card key="b2" id="b2" page={pageWidth}/>,<Card key="b3" id="b3" page={pageWidth}/>]
 return <>{location.search.includes("reverse")?nodes.reverse():nodes}<Other/><article id="token" className="w-80">Unrelated</article></>
}
function Reports(){return <><Card id="r1"/><Card id="r2"/>{location.search.includes("later")&&<Card id="r3"/>}</>}
createRoot(document.getElementById("root")).render(location.pathname==="/billing"?<Billing/>:<Reports/>)`;
const all = ["b1", "b2", "b3", "r1", "r2"];
const affected = { instance: ["b1"], page: all.slice(0, 3), global: all };
const routes = ["/billing", "/reports", "/billing?reverse"];
function profileFor(text) {
  const caller = text.indexOf('<Card key="b1"');
  function slot(anchor, expected, details) {
    const start = text.indexOf(anchor) + anchor.length;
    assert.equal(text.slice(start, start + expected.length), expected);
    return { start, end: start + expected.length, expected, ...details };
  }
  return {
    component: "main.jsx#Card",
    definition: "Card",
    page: "Billing",
    route: "/billing",
    slot: "root",
    selected: "b1",
    range: [768, 1024],
    probe: 336,
    revision: revision(text),
    members: {
      "/billing": ["b1", "b2", "b3", "other", "token"],
      "/reports": ["r1", "r2"],
      "/billing?reverse": ["b3", "b2", "b1", "other", "token"],
    },
    pageUses: affected.page,
    componentUses: all,
    overrides: [],
    unknown: [],
    slots: {
      instance: slot('id="b1" width="', "inherit", {
        owner: "Billing",
        prop: "width",
        caller,
      }),
      page: slot('const pageWidth="', "inherit", {
        owner: "Billing",
        binding: "pageWidth",
      }),
      global: slot('const defaultWidth="', "md:w-80", {
        owner: "Card",
        binding: "defaultWidth",
      }),
    },
  };
}
async function project(t, scratch, ask, text = original, customize = () => {}) {
  const root = await mkdtemp(resolve(".test-component-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await materialize(root, text);
  for (const [name, content] of Object.entries(extra))
    await writeFile(join(root, name), content);
  const file = join(root, "main.jsx"),
    profile = profileFor(text);
  const identity = {
    project: root,
    session: crypto.randomUUID(),
    document: crypto.randomUUID(),
    instance: "mount-1",
    selected: "b1",
    caller: profile.slots.instance.caller,
    component: profile.component,
    slot: "root",
    route: "/billing",
    pageOwner: "Billing",
    viewport: 900,
    theme: "base",
    conditions: ["md"],
  };
  customize(profile, identity);
  const rendered = [];
  const render = async (input, persisted) => {
    if (persisted) assert.equal(await readFile(file, "utf8"), input);
    const samples = await matrix(scratch, input, routes, extra);
    rendered.push(samples);
    return samples;
  };
  const app = await openPreview(t);
  const mapper = ok(
    await createMapper(
      root,
      ["main.jsx", "other.jsx", "app.css"],
      ["index.html"],
      { react: true, tailwind: "app.css" },
    ),
  );
  const server = await createServer({
    root,
    configFile: false,
    plugins: [tailwind(), mapper.plugin],
    logLevel: "error",
    server: { hmr: false, host: "127.0.0.1", port: 0 },
  });
  t.after(async () => {
    await server.close();
    await mapper.close();
  });
  await server.listen();
  const origin = new URL(server.resolvedUrls.local[0]).origin;
  await app.setViewportSize({ width: 900, height: 900 });
  await app.goto(origin + "/billing");
  await app.locator("#b1").waitFor({ timeout: 6000 });
  const session = ok(await mapper.attach(app, origin));
  const observation = ok(await session.select({ x: 10, y: 10 })).observation;
  const inspect = async () => {
    const mount = await session.componentMount(observation);
    if (!mount.ok)
      throw Object.assign(Error(mount.error.message), {
        code: mount.error.code,
      });
    return { ...identity, ...observation.target.frame, ...mount.value };
  };
  const resolveEvidence = componentResolver({ file, profile, render, inspect });
  const engine = await scopedEdits({
    file,
    dependencies: ["index.html", "app.css", "other.jsx"].map((name) =>
      join(root, name),
    ),
    ask,
    resolve: resolveEvidence,
    render,
  });
  return { engine, rendered, file, profile, identity, resolveEvidence, app };
}
const labels = {
  instance: "This instance only",
  page: "Entire page",
  global: "Global component",
};
for (const path of ["canvas", "inspector"])
  for (const scope of Object.keys(labels)) {
    test(path + " / " + scope, async (t) => {
      const studio = await openPreview(t),
        scratch = await openPreview(t);
      const errors = [];
      for (const page of [studio, scratch])
        page.on("pageerror", (e) => errors.push(e.message));
      let count = 0;
      const f = await project(t, scratch, (review) => {
        count++;
        return studio.evaluate(askScope, review);
      });
      const bridge = scopedControls(f.engine);
      for (const [name, fn] of Object.entries(bridge))
        await studio.exposeFunction(name, fn);
      await studio.setContent(
        '<input type="number" id="input" value="320"><button id="handle">Resize</button><button id="apply">Apply</button><button id="cancel">Cancel</button><output id="result"></output>',
      );
      await studio.addScriptTag({
        content:
          "(" +
          bindSharedWidth.toString() +
          ')({input,handle,apply,cancel:document.querySelector("#cancel"),status:result},{preview,commit,cancel:window.cancel})',
      });
      if (path === "canvas") {
        const box = await studio.locator("#handle").boundingBox();
        await studio.mouse.move(box.x + 4, box.y + 4);
        await studio.mouse.down();
        await studio.mouse.move(box.x + 20, box.y + 4);
        await studio.mouse.up();
      } else {
        await studio.locator("input").fill("336");
        await studio.keyboard.press("Enter");
      }
      const choose = studio.getByRole("button", {
        name: labels[scope],
        exact: true,
      });
      await choose.waitFor({ timeout: 30000 });
      assert.equal(
        await choose.isEnabled(),
        true,
        await studio.locator("dialog").innerText(),
      );
      await choose.click();
      if (scope !== "instance")
        await studio
          .getByText("Confirm " + labels[scope].toLowerCase(), { exact: true })
          .click();
      await studio.locator("#apply:enabled").waitFor({ timeout: 30000 });
      assert.match(await studio.locator("output").innerText(), /Preview/);
      assert.equal(await readFile(f.file, "utf8"), original);
      await studio.locator("#apply").click();
      await studio
        .getByText("verified", { exact: true })
        .waitFor({ timeout: 30000 });
      assert.equal(count, 1);
      const { start, end } = f.profile.slots[scope];
      const next =
        original.slice(0, start) + "md:w-[336px]" + original.slice(end);
      assert.equal(await readFile(f.file, "utf8"), next);
      assert.deepEqual(f.engine.counts(), [1, 0]);
      const saved = f.rendered.at(-1);
      const changed = saved
        .filter((s) => s.width === 900 && !s.route.includes("?"))
        .flatMap((s) =>
          s.items.filter((i) => i.width === 336).map((i) => i.id),
        );
      assert.deepEqual(changed, affected[scope]);
      console.log(path, scope, start, end, changed);
      const future = await matrix(scratch, next, ["/reports?later"], extra);
      assert.equal(
        future[2].items.find((i) => i.id === "r3").width,
        scope === "global" ? 336 : 320,
      );
      assert.equal((await f.engine.undo()).state, "verified");
      assert.equal(await readFile(f.file, "utf8"), original);
      assert.equal((await f.engine.redo()).state, "verified");
      assert.equal(await readFile(f.file, "utf8"), next);
      assert.deepEqual(errors, []);
    });
  }
test("omitting the other module from the scan makes global unsafe", async (t) => {
  const page = await openPreview(t);
  const incomplete = { "other.jsx": extra["other.jsx"] };
  const before = await matrix(page, original, ["/billing"], incomplete);
  const after = await matrix(
    page,
    original.replace("md:w-80", "md:w-[336px]"),
    ["/billing"],
    incomplete,
  );
  const width = (rows) =>
    rows[2].items.find((item) => item.id === "other").width;
  assert.equal(width(before), 320);
  assert.notEqual(width(after), width(before));
  console.log("unscanned other at 900px", width(before), width(after));
});
test("an explicit override blocks page coverage and survives a global change", async (t) => {
  const scratch = await openPreview(t);
  const source = original.replace(
    'id="b3" page',
    'id="b3" width="md:w-64" page',
  );
  const f = await project(
    t,
    scratch,
    (review) => {
      const [one, page, global] = review.choices;
      assert.ok(one.source);
      assert.equal(page.source, null);
      assert.match(page.reason, /override/);
      assert.deepEqual(global.overrides, ["b3"]);
      assert.deepEqual(global.affected, ["b1", "b2", "r1", "r2"]);
      return { command: review.command, scope: "global", confirmed: true };
    },
    source,
    (p) => (p.overrides = ["b3"]),
  );
  const handle = await f.engine.begin();
  f.engine.update(handle, 1, 336);
  assert.equal((await f.engine.commit(handle, 1)).state, "verified");
  assert.equal(
    f.rendered.at(-1)[2].items.find((i) => i.id === "b3").width,
    256,
  );
});
test("route change after preview expires approval even with identical geometry", async (t) => {
  const scratch = await openPreview(t);
  const f = await project(t, scratch, (r) => ({
    command: r.command,
    scope: "instance",
  }));
  const handle = await f.engine.begin();
  f.engine.update(handle, 1, 336);
  await f.engine.preview(handle);
  await f.app.evaluate(() => history.pushState({}, "", "/reports"));
  await assert.rejects(f.engine.commit(handle, 1), { code: "STALE_TARGET" });
  assert.equal(await readFile(f.file, "utf8"), original);
  assert.deepEqual(f.engine.counts(), [0, 0]);
});
test("a dropped class or collateral style change cannot enable any scope", async (t) => {
  const scratch = await openPreview(t);
  for (const text of [
    original.replace("),active)", '),"md:w-80")'),
    original.replace("),active)", '),active,active.includes("336")&&"p-4")'),
  ]) {
    const f = await project(
      t,
      scratch,
      () => {
        throw Error("unexpected prompt");
      },
      text,
    );
    const evidence = await f.resolveEvidence();
    for (const option of Object.values(evidence.offers))
      assert.match(option.reason, /isolated build/);
    assert.equal(await readFile(f.file, "utf8"), text);
  }
});

import test from "node:test";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";
import { nextBuildBarrier } from "../runtime/next-build.mjs";

function fixture() {
  const callbacks = {};
  let invalidations = 0;
  const compiler = {hooks:Object.fromEntries(["thisCompilation","done","failed"].map(k=>[k,{tap(_name,fn){callbacks[k]=fn;}}])),
    watching:{invalidate(){invalidations++;}}};
  const barrier=nextBuildBarrier();
  barrier.plugin.apply(compiler);
  const done=(error=false)=>callbacks.done({hasErrors:()=>error,compilation:{fileDependencies:new Set(["/preview/page.jsx"])}});
  callbacks.thisCompilation();done();
  return {barrier,callbacks,done,invalidations:()=>invalidations};
}
test("Next mirror gate does not accept a compile that began before the latest revision",async()=>{
  const f=fixture();
  f.barrier.changed(["/preview/page.jsx"]);
  f.callbacks.thisCompilation();
  f.barrier.changed(["/preview/page.jsx"]);
  f.done();
  const early=await Promise.race([f.barrier.ready().then(()=>"ready"),new Promise(r=>setTimeout(()=>r("pending"),75))]);
  assert.equal(early,"pending");assert.equal(f.invalidations(),2);
  f.callbacks.thisCompilation();f.done();await f.barrier.ready();
});
test("Next mirror gate surfaces compilation failure and permits a new successful revision",async()=>{
  const f=fixture();
  f.barrier.changed(["/preview/page.jsx"]);
  f.callbacks.thisCompilation();f.done(true);
  await assert.rejects(f.barrier.ready(),/NEXT_BUILD_FAILED/);
  f.barrier.changed(["/preview/page.jsx"]);
  f.callbacks.thisCompilation();f.done();await f.barrier.ready();
});

test("webpack retires a departing document even without a hot disposal", async () => {
  const driver = await readFile(new URL("../runtime/next-guest.js", import.meta.url), "utf8");
  const window = new EventTarget();
  const preview = runInNewContext(driver + "\npreviewDriver", {
    settings: { bundler: "webpack", records: [] },
    window,
  });
  let retired = 0;
  preview.subscribe({ before: () => retired++ });
  const hide = persisted => window.dispatchEvent(Object.assign(new Event("pagehide"), { persisted }));
  hide(true);
  assert.equal(retired, 0, "a cached document can resume");
  hide(false);
  assert.equal(retired, 1);
});

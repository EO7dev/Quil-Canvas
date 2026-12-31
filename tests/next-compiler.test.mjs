import {test} from "node:test";
import assert from "node:assert/strict";
import {nextDriver} from "../runtime/next.mjs";

test("Next 16 default and explicit compiler plans never substitute Webpack for Turbopack",()=>{
 for(const script of ["next dev","next dev --port 3000","next dev --turbo","next dev --turbopack"])
  assert.deepEqual(nextDriver.plan(script),{bundler:"turbopack"});
 assert.deepEqual(nextDriver.plan("next dev --webpack"),{bundler:"webpack"});
 for(const script of ["next dev --webpack --turbopack","next dev --port 65536","next dev --port 80","next dev --port 3000 --hostname other","next dev && node other.js","npm run dev","next build","next dev --unknown","next dev\n","next dev --webpack "])
  assert.equal(nextDriver.plan(script),undefined,script);
});

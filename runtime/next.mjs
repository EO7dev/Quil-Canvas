import { nextAssets } from "./next-assets.mjs";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { hash } from "../src/engine/project/disk.ts";
import { nextConfiguration, assertNextConfiguration } from "./next-config.mjs";

function plan(script) {
  const m=/^next dev(?: --(webpack|turbo|turbopack))?(?: (?:--port|-p) ([1-9]\d{0,4}))?$/.exec(script);
  if(!m || (m[2] && (+m[2]>65535 || +m[2]<1024)))return;
  return {bundler:m[1]==="webpack"?"webpack":"turbopack"};
}
function installed(lease) {
  return [lease.root, lease.workspaceRoot].find((root)=>
    existsSync(join(root,"node_modules/next/package.json")));
}
function supportedVersion(lease){
  const base=installed(lease);
  return !!base && /^16\./.test(JSON.parse(readFileSync(join(base,"node_modules/next/package.json"))).version);
}
function configuration(lease){
  const config=nextConfiguration(lease.root,lease.workspaceRoot);
  if(config.hooks.some(n=>!lease.authored.includes(n)))throw Object.assign(Error("Next request hook was not indexed."),{code:"NEXT_CONFIG_UNSUPPORTED"});
  if(lease.authored.some(n=>/\.(?:tsx?|mts|cts)$/i.test(n))&&!config.files.some(([n])=>n==="tsconfig.json"))
    throw Object.assign(Error("TypeScript source requires a reviewed tsconfig.json and installed compiler dependencies."),{code:"NEXT_CONFIG_UNSUPPORTED"});
  return config;
}
export function supportsNext(lease) {
  try {
    return supportedVersion(lease) && lease.inputsCurrent() && !!configuration(lease);
  } catch { return false; }
}
export const nextDriver = {
  plan, configuration: lease => ({...configuration(lease),assets:nextAssets(lease.root)}),
  current: (lease,snapshot)=>assertNextConfiguration(lease.root,snapshot,lease.workspaceRoot),
  inspect(lease, script, { fault, trust }) {
    if(!lease.inputsCurrent()) trust();
    const manifest=readFileSync(join(lease.root,"package.json"));
    if(hash(manifest)!==lease.catalog.manifest) trust();
    const {scripts={}}=JSON.parse(manifest);
    if(!supportedVersion(lease)||!lease.catalog.scripts.includes(script)||
        !plan(scripts[script])||scripts["pre"+script]||scripts["post"+script])
      fault("UNSUPPORTED","Choose a Next 16 project with a supported development script.");
    try {configuration(lease);} catch(error) {
      fault("UNSUPPORTED",error.code==="NEXT_CONFIG_UNSUPPORTED"?error.message:"Cannot confirm Next configuration.",
        "Use a supported declarative Next/TypeScript/PostCSS configuration or open a different project.");
    }
    if(!lease.inputsCurrent()) trust();
    return scripts[script];
  },
  environment(configuration,services) {
    const env = {};
    for(const key of ["PATH","Path","HOME","USERPROFILE","SystemRoot","WINDIR","TEMP","TMP","TMPDIR","LANG","LC_ALL","PATHEXT","ComSpec"])
      if(process.env[key]!==undefined)env[key]=process.env[key];
    return {...env,...configuration.options.env,...services?.environment()};
  },
  child: new URL("./next-child.mjs", import.meta.url),
  bridgeOptions: (lease) => ({
    files: lease.authored.map((n) => [n, lease.resolve(n).file]),
  }),
  context: (lease) => (supportsNext(lease) ? { launch: "next-dev" } : {}),
};

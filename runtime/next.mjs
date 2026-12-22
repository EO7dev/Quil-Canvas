import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { hash } from "../src/engine/project/disk.ts";

const plan = (script) =>
  /^next dev(?: --webpack)?$/.test(script) ? {} : undefined;
function installed(lease) {
  return [lease.root, lease.workspaceRoot].find((root) =>
    existsSync(join(root, "node_modules/next/package.json")),
  );
}
export function supportsNext(lease) {
  try {
    const base = installed(lease);
    return (
      !!base &&
      /^16\./.test(
        JSON.parse(readFileSync(join(base, "node_modules/next/package.json")))
          .version,
      ) &&
      !readdirSync(lease.root).some((n) =>
        /^(next\.config\.|\.env|(?:js|ts)config\.|postcss\.config\.|middleware\.|proxy\.)/.test(
          n,
        ),
      ) &&
      !lease.authored.some((n) =>
        /^(?:src\/)?(?:instrumentation(?:-client)?|middleware|proxy)\./.test(n),
      )
    );
  } catch {
    return false;
  }
}
export const nextDriver = {
  plan,
  inspect(lease, script, { fault, trust }) {
    if (!lease.inputsCurrent()) trust();
    const manifest = readFileSync(join(lease.root, "package.json"));
    if (hash(manifest) !== lease.catalog.manifest) trust();
    const { scripts = {} } = JSON.parse(manifest);
    if (
      !supportsNext(lease) ||
      !lease.catalog.scripts.includes(script) ||
      !plan(scripts[script]) ||
      scripts["pre" + script] ||
      scripts["post" + script]
    )
      fault(
        "UNSUPPORTED",
        "Choose a plain Next 16 development project with default configuration.",
      );
    return scripts[script];
  },
  child: new URL("./next-child.mjs", import.meta.url),
  bridgeOptions: (lease) => ({
    files: lease.authored.map((n) => [n, lease.resolve(n).file]),
  }),
  context: (lease) => (supportsNext(lease) ? { launch: "next-dev" } : {}),
};

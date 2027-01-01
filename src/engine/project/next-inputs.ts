// Next looks at configuration outside the authored JSX/CSS graph. In particular
// dotfiles are not indexed, and some tools resolve configuration up the tree.
// Never read an environment file or external config. Pin its *presence* instead.
import { lstatSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { hash } from "./disk.ts";

export const nextConfigName = (name: string) =>
  /^(?:quil\.next\.json$|next\.config(?:\.|$)|(?:ts|js)config(?:\.|$)|postcss(?:\.config)?(?:\.|$)|\.postcssrc(?:\.|$)|(?:\.babelrc|babel\.config)(?:\.|$)|(?:tailwind|swc)\.config(?:\.|$)|\.swcrc(?:\.|$)|\.env(?:\.|$)|(?:\.browserslistrc|browserslist)(?:\.|$)|(?:middleware|proxy|instrumentation(?:-client)?)(?:\.|$))/i.test(name);

function present(parent: string, name: string) {
  const st = lstatSync(join(parent, name));
  return [name, String(st.dev), String(st.ino), st.size, st.mtimeMs, st.ctimeMs,
    st.isSymbolicLink() ? "link" : st.isFile() ? "file" : "other"];
}

export function nextConfigEntries(root: string) {
  const local = readdirSync(root).filter(nextConfigName).sort();
  const src = join(root, "src");
  let nested: string[] = [];
  try {
    const st = lstatSync(src);
    if (st.isDirectory()) nested = readdirSync(src).filter(nextConfigName).sort();
    // A symlinked src directory cannot be trusted as an authored root.
    else if (st.isSymbolicLink()) nested.push("<symlink>");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
  }
  // PostCSS and Next's config search use find-up. A config outside the root
  // is not copied (and is never read or run by Quil).
  const inherited: string[][] = [];
  const ancestorManifests: string[] = [];
  let parent = dirname(root);
  while (parent !== root) {
    const entries = readdirSync(parent);
    if(entries.includes("package.json"))ancestorManifests.push(parent);
    const names = entries.filter(n =>
      /^(?:next\.config(?:\.|$)|postcss(?:\.config)?(?:\.|$)|\.postcssrc(?:\.|$)|(?:\.babelrc|babel\.config)(?:\.|$)|\.browserslistrc(?:\.|$)|browserslist(?:\.|$))/i.test(n)).sort();
    if (names.length) inherited.push(names);
    const up = dirname(parent);
    if (up === parent) break;
    parent = up;
  }
  return {local, nested, inherited, ancestorManifests};
}

export function nextConfigStamp(root: string, workspace = root) {
  const {local, nested, inherited, ancestorManifests} = nextConfigEntries(root);
  return hash(JSON.stringify({
    sharedBase: workspace !== root && readdirSync(workspace).includes("tsconfig.base.json")
      ? present(workspace,"tsconfig.base.json") : null,
    local: local.map(n => present(root, n)),
    nested: nested.map(n => n === "<symlink>" ? n : present(join(root, "src"), n)),
    inherited,
    ancestorManifests:ancestorManifests.map(parent=>present(parent,"package.json")),
  }));
}

import postcss, { type Rule } from "postcss";
import { posix } from "node:path";
import type { ResolvedConfig } from "vite";
import type { Sources } from "../project/sources.ts";
import { refuse } from "../mapping/result.ts";

function unsupported(): never {
  return refuse(
    "UNSUPPORTED",
    "CSS Module composition or compiler evidence is incomplete.",
    "Inspect the original local class and the Vite PostCSS export list.",
  );
}
export interface ModuleSheet {
  text: string;
  exports: Record<string, string[]>;
  origins: { file: string; index: number }[];
}

// Restrict this projection to local classes and one direct composition.
// The browser checks the entire projection against the emitted CSSOM.
export function projectModule(
  file: string,
  files: Map<string, string>,
  json: Record<string, string>,
): ModuleSheet {
  const parse = (path: string) => {
    const text = files.get(path);
    if (text === undefined) return unsupported();
    const entries = new Map<string, { rule: Rule; index: number }>();
    for (const node of postcss.parse(text, { from: undefined }).nodes) {
      if (node.type === "comment") continue;
      if (
        node.type !== "rule" ||
        !/^\.[A-Za-z_][\w-]*$/.test(node.selector) ||
        node.nodes.some((n) => n.type !== "decl" && n.type !== "comment")
      )
        return unsupported();
      const name = node.selector.slice(1);
      if (entries.has(name)) return unsupported();
      entries.set(name, { rule: node, index: entries.size });
    }
    return entries;
  };
  const entries = parse(file);
  const names = new Map<string, string>();
  const origins: ModuleSheet["origins"] = [];
  const external: string[] = [],
    local: string[] = [];
  const exports = Object.fromEntries(
    Object.entries(json).map(([name, list]) => [name, list.split(/\s+/)]),
  );
  if (Object.keys(exports).length !== entries.size) return unsupported();
  function emit(
    path: string,
    entry: { rule: Rule; index: number },
    generated: string,
  ) {
    const key = path + "#" + entry.index;
    if (
      !/^[A-Za-z_][\w-]*$/.test(generated) ||
      (names.has(generated) && names.get(generated) !== key)
    )
      return unsupported();
    names.set(generated, key);
    const copy = entry.rule.clone({ selector: "." + generated });
    copy.walkDecls("composes", (d) => {
      d.remove();
    });
    return copy.toString();
  }
  for (const [name, entry] of entries) {
    if (!Object.hasOwn(exports, name)) return unsupported();
    const list = exports[name];
    const composition = entry.rule.nodes.filter(
      (n) => n.type === "decl" && n.prop === "composes",
    );
    if (composition.length > 1 || list.length !== 1 + composition.length)
      return unsupported();
    if (composition.length) {
      const declaration = composition[0];
      if (declaration.type !== "decl") return unsupported();
      const match =
        /^([\w-]+)(?: from (["'])(\.\/[\w./-]+\.module\.css)\2)?$/.exec(
          declaration.value,
        );
      if (!match) return unsupported();
      const path = match[3] ? posix.join(posix.dirname(file), match[3]) : file;
      const base = parse(path).get(match[1]);
      if (
        !base ||
        base.rule.nodes.some((n) => n.type === "decl" && n.prop === "composes")
      )
        return unsupported();
      if (path !== file) {
        if (external.length || parse(path).size !== 1) return unsupported();
        external.push(emit(path, base, list[1]));
        origins.push({ file: path, index: base.index });
      } else if (exports[match[1]]?.[0] !== list[1]) return unsupported();
    }
    local.push(emit(file, entry, list[0]));
  }
  for (const { index } of entries.values()) origins.push({ file, index });
  return { text: [...external, ...local].join("\n"), origins, exports };
}

export function moduleIndex(project: Sources) {
  const captured = new Map<string, Record<string, string>>();
  const files = new Map(project.sources.map((s) => [String(s.file), s.text]));
  let reason = "Missing Vite CSS Module export.";
  function configure(c: ResolvedConfig) {
    const options = c.css.modules;
    if (
      c.css.transformer === "lightningcss" ||
      options === false ||
      options?.scopeBehaviour === "global" ||
      options?.globalModulePaths?.length ||
      options?.exportGlobals
    ) {
      reason = "Unsupported CSS Module compiler or global scope.";
      return;
    }
    const previous = options?.getJSON;
    c.css.modules = {
      ...options,
      getJSON(...args) {
        const [path, json] = args;
        const source = project.byPath.get(path.replaceAll("\\", "/"));
        const copy = { ...json };
        const result = previous?.apply(this, args);
        if (source) {
          const before = captured.get(source.file);
          if (before && JSON.stringify(before) !== JSON.stringify(copy))
            project.invalidateBuild();
          captured.set(source.file, copy);
        }
        return result;
      },
    };
  }
  function snapshot() {
    const sheets = new Map<string, ModuleSheet>();
    const owners = new Map<string, string>();
    for (const [file, json] of captured) {
      const sheet = projectModule(file, files, json);
      const ast = postcss.parse(sheet.text);
      let i = 0;
      ast.walkRules((r) => {
        const key = JSON.stringify(sheet.origins[i++]);
        if (owners.has(r.selector) && owners.get(r.selector) !== key)
          unsupported();
        owners.set(r.selector, key);
      });
      sheets.set(file, sheet);
    }
    if (
      !sheets.size &&
      Array.from(files.keys()).some((f) => f.endsWith(".module.css"))
    )
      refuse(
        "UNSUPPORTED",
        reason,
        "Use a loaded local CSS Module with the PostCSS adapter.",
      );
    return sheets;
  }
  return { configure, snapshot };
}

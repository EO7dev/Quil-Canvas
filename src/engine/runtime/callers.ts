import { parse } from "@babel/parser";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { posix, join } from "node:path";
import { readFileSync } from "node:fs";
import type MagicString from "magic-string";
import type * as t from "@babel/types";
import babel, { type NodePath } from "@babel/traverse";
import type { Source } from "../../../contracts/Quil-Engine-Contract";
import type { Sources } from "../project/sources.ts";
import { refuse } from "../mapping/result.ts";
const walk = (babel as unknown as { default: typeof babel }).default ?? babel;
const virtual = "virtual:quil-caller";
const helper = `
const links=new WeakMap()
export function read(props){return links.get(props)}
export function record(element,site,parent){
  const props=element?.props
  if(props&&typeof props==="object"){
    const prior=links.get(parent)
    const key=site+"."+crypto.randomUUID()
    links.set(props,links.has(props)?null:key+(prior?"/"+prior:""))
  }
  return element
}`;
function reject(): never {
  return refuse(
    "UNSUPPORTED",
    "React call evidence is unavailable.",
    "Use an approved React version and an intact props parameter.",
  );
}
type JSX = NodePath<t.JSXElement>;
type Receiver = {
  name: string;
  identity: string;
  parameter: string;
  fn: NodePath<t.FunctionDeclaration>;
};
export type Call = {
  id: string;
  receiver?: Receiver;
  target: string;
  source: Source;
  path: JSX;
  repeated: boolean;
};
export type Host = { receiver: Receiver; path: JSX; source: Source };
function receiver(path: JSX, file: string): Receiver | undefined {
  const fn = path.findParent((p) => p.isFunctionDeclaration());
  if (
    !fn?.isFunctionDeclaration() ||
    !fn.node.id ||
    fn.node.params.length !== 1
  )
    return;
  const param = fn.node.params[0];
  if (
    param.type !== "Identifier" ||
    fn.scope.getBinding(param.name) !== path.scope.getBinding(param.name)
  )
    return;
  if (!fn.scope.getBinding(fn.node.id.name)?.constant) return;
  if (!fn.parentPath.isProgram() && !fn.parentPath.isExportNamedDeclaration())
    return;
  return {
    name: fn.node.id.name,
    identity: file + "#" + fn.node.id.name,
    parameter: param.name,
    fn,
  };
}
function targetOf(path: JSX, tag: string, source: Source) {
  const binding = path.scope.getBinding(tag);
  if (!binding || binding.constantViolations.length) return;
  if (binding.path.isFunctionDeclaration() && binding.scope.path.isProgram())
    return source.file + "#" + tag;
  if (
    !binding.path.isImportSpecifier() ||
    !binding.path.parentPath.isImportDeclaration()
  )
    return;
  const from = binding.path.parentPath.node.source.value;
  const imported = binding.path.node.imported;
  if (
    !from.startsWith(".") ||
    !/\.[jt]sx$/.test(from) ||
    imported.type !== "Identifier"
  )
    return;
  return posix.join(posix.dirname(source.file), from) + "#" + imported.name;
}
export function callerIndex(project: Sources) {
  const req = createRequire(join(project.directory, "package.json"));
  function pinned() {
    return ["react", "react-dom"].every((name) => {
      const version = JSON.parse(
        readFileSync(req.resolve(name + "/package.json"), "utf8"),
      );
      return version.name === name && version.version === "19.3.1";
    });
  }
  try {
    if (!pinned()) return reject();
  } catch {
    return reject();
  }
  project.validateEnvironment(pinned);
  // Include approved but unloaded routes without evaluating their modules.
  const consumers: {
    target: string;
    file: string;
    revision: string;
    start: number;
    end: number;
  }[] = [];
  const unknown: string[] = [];
  for (const source of project.sources) {
    if (!/\.[jt]sx$/.test(source.file)) continue;
    try {
      const ast = parse(source.text, {
        sourceType: "module",
        plugins: [
          "jsx",
          ...(source.file.endsWith(".tsx") ? ["typescript" as const] : []),
        ],
      });
      walk(ast, {
        JSXElement(path) {
          const opening = path.node.openingElement;
          if (
            opening.name.type !== "JSXIdentifier" ||
            !/^[A-Z]/.test(opening.name.name)
          )
            return;
          const target = targetOf(path, opening.name.name, source);
          if (target)
            consumers.push({
              target,
              file: source.file,
              revision: source.revision,
              start: opening.start!,
              end: opening.end!,
            });
          else unknown.push(source.file + "@" + opening.start);
        },
      });
    } catch {
      unknown.push(source.file);
    }
  }
  const calls = new Map<string, Call>();
  const hosts = new Map<string, Host>();
  function collect(
    source: Source,
    ast: t.File,
    code: MagicString,
    bom: number,
    styled?: ReadonlyMap<number, unknown>,
  ) {
    const suffix = randomUUID().replaceAll("-", "");
    const record = "__record" + suffix,
      read = "__read" + suffix;
    if (/data-quil-call/.test(source.text)) return reject();
    walk(ast, {
      JSXElement(path) {
        const { openingElement: opening } = path.node;
        if (opening.name.type !== "JSXIdentifier") return;
        const name = opening.name.name;
        const parent = receiver(path, source.file);
        if (/^[a-z]/.test(name) || styled?.has(opening.start!)) {
          if (
            !parent ||
            opening.attributes.some((a) => a.type === "JSXSpreadAttribute")
          )
            return;
          hosts.set(source.file + "@" + opening.start, {
            path,
            source,
            receiver: parent,
          });
          code.appendLeft(
            opening.end! - bom - (opening.selfClosing ? 2 : 1),
            " data-quil-call={" + read + "(" + parent.parameter + ")}",
          );
          return;
        }
        const target = targetOf(path, name, source);
        if (!target || path.parentPath.isJSXAttribute()) return;
        const id = randomUUID();
        const repeated = !!path.findParent(
          (p) =>
            p.isLoop() ||
            p.isArrowFunctionExpression() ||
            p.isFunctionExpression(),
        );
        calls.set(id, { id, target, source, path, receiver: parent, repeated });
        const braces =
          path.parentPath.isJSXElement() || path.parentPath.isJSXFragment();
        code.appendLeft(
          path.node.start! - bom,
          (braces ? "{" : "") + record + "(",
        );
        code.appendLeft(
          path.node.end! - bom,
          ',"' +
            id +
            '",' +
            (parent?.parameter ?? "void 0") +
            ")" +
            (braces ? "}" : ""),
        );
      },
    });
    code.append(
      "\nimport {record as " +
        record +
        ",read as " +
        read +
        '} from "' +
        virtual +
        '";\n',
    );
  }
  return {
    collect,
    consumers,
    unknown,
    hosts,
    calls,
    resolveId(id: string) {
      if (id === virtual) return "\0" + virtual;
    },
    load(id: string) {
      if (id === "\0" + virtual) return helper;
    },
    clear() {
      calls.clear();
      hosts.clear();
    },
  };
}
export type Callers = ReturnType<typeof callerIndex>;

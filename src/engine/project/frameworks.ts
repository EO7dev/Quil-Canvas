import type { Project } from "../../../contracts/Quil-Engine-Contract";

type Framework = Project["framework"];
type RouteHint = {
  pattern: string | null;
  unresolved: boolean;
  offset: number;
};
type Profile = {
  matches(dependencies: ReadonlySet<string>): boolean;
  warning?: string;
  preview?: { label: string; exampleOrigin: string };
  route?: (name: string) => RouteHint | undefined;
};

// Conventional filenames supply hints only. No user config or server module is run.
function nextRoute(name: string): RouteHint | undefined {
  const match = /^(?:src\/)?(app|pages)\/(.+)\.[jt]sx?$/.exec(name);
  if (!match) return;
  const app = match[1] === "app";
  const path = match[2].split("/");
  if (app) {
    if (path.pop() !== "page" || path.some((s) => s.startsWith("_"))) return;
  } else {
    if (path[0] === "api" || /^_(app|error|document)$/.test(match[2])) return;
    if (path.at(-1) === "index") path.pop();
  }
  const segments: string[] = [];
  let dynamic = false;
  for (const part of path) {
    if (app && /^\([^()]+\)$/.test(part)) continue;
    if (/^\[\[\.\.\.[\w-]+\]\]$/.test(part) && part === path.at(-1)) {
      dynamic = true;
      segments.push("*?");
      continue;
    }
    const param = /^\[([\w-]+)\]$/.exec(part);
    if (param) {
      dynamic = true;
      segments.push(":" + param[1]);
    } else if (/^\[\.\.\.[\w-]+\]$/.test(part)) {
      dynamic = true;
      segments.push("*");
    } else if (/^[\w-]+$/.test(part)) segments.push(part);
    else return { pattern: null, unresolved: true, offset: 0 };
  }
  return { pattern: "/" + segments.join("/"), unresolved: dynamic, offset: 0 };
}

const profiles: Partial<Record<Framework, Profile>> = {
  next: {
    matches: (d) => d.has("next"),
    route: nextRoute,
    preview: { label: "Next.js 16", exampleOrigin: "http://127.0.0.1:3000" },
    warning:
      "Live preview supports bounded Next.js 16 configurations in a temporary development copy of indexed source. Review the development compiler and configuration before starting.",
  },
  "react-vite": {
    preview: { label: "Vite", exampleOrigin: "http://127.0.0.1:5173" },
    matches: (d) => d.has("react") && d.has("vite") && !d.has("next"),
  },
};
export function detectFramework(technologies: readonly string[]): Framework {
  const deps = new Set(technologies);
  const hits = (Object.keys(profiles) as Framework[]).filter((id) =>
    profiles[id]?.matches(deps),
  );
  return hits.length === 1 ? hits[0] : deps.size ? "other" : "unknown";
}
export function frameworkWarning(id: Framework) {
  return (
    profiles[id]?.warning ??
    (profiles[id] ? undefined : "No supported React/Vite runtime detected.")
  );
}
export function fileRoute(id: Framework, name: string) {
  return profiles[id]?.route?.(name);
}

export function previewProfile(id: Framework) {
  return profiles[id]?.preview;
}

// Resolve only explicit local examples. Never guess a customer's identifier.
export function resolveNextPath(pattern:string, values:Record<string,string>) {
  const parts:string[]=[];
  for(const part of pattern.split("/").slice(1)){
    const catchAll=part==="*"||part==="*?";
    const value=catchAll||part.startsWith(":") ? values[part]??"" : part;
    if(part==="*?"&&!value) continue;
    if(!catchAll && value.includes("/"))return;
    for(const segment of value.split("/")){
      if(!/^[A-Za-z0-9_~-][A-Za-z0-9_.~-]*$/.test(segment)||segment.includes(".."))return;
      parts.push(segment);
    }
  }
  const result="/"+parts.join("/");
  if(result.length<=1024)return result;
}

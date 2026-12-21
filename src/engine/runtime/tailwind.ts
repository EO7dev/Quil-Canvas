import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join, dirname, posix } from "node:path";
import { createHash } from "node:crypto";
import type { ResolvedConfig } from "vite";
import type { Sources } from "../project/sources.ts";
import { refuse } from "../mapping/result.ts";

export function decline(message: string): never {
  return refuse(
    "UNSUPPORTED",
    message,
    "Inspect the authored class list and regenerate the stylesheet with a supported Tailwind v4 Vite build.",
  );
}
export interface Utilities {
  file: string;
  css: string;
  compiler: {
    version: string;
    plugin: string;
    scan: string;
    prefix: string;
    scale: number;
    breakpoints: Record<string, number>;
    digest: string;
    inputs: string[];
  };
}

// The project opts in with its authored entry, never a generated CSS path.
// Capture output immediately after the pinned Vite plugin, before CSS import wrapping.
export function utilityIndex(project: Sources, file: string) {
  const source = project.sources.find((s) => s.file === file);
  if (!source || !file.endsWith(".css"))
    return decline("Approve the original Tailwind entry.");
  const text = source.text;
  let ready = false;
  let css = "";
  function versions() {
    const req = createRequire(join(project.directory, "package.json"));
    const pkg = JSON.parse(
      readFileSync(req.resolve("tailwindcss/package.json"), "utf8"),
    );
    const vite = JSON.parse(
      readFileSync(
        join(dirname(req.resolve("@tailwindcss/vite")), "../package.json"),
        "utf8",
      ),
    );
    return [pkg.name, pkg.version, vite.name, vite.version].join("/");
  }
  function configure(c: ResolvedConfig) {
    const names = c.plugins.map((p) => p.name);
    const index = names.indexOf("@tailwindcss/vite:generate:serve");
    if (
      index < 0 ||
      index >= names.indexOf("quil-read-only") ||
      names.lastIndexOf(names[index]) !== index
    )
      return;
    try {
      const baseline = versions();
      if (baseline !== "tailwindcss/4.3.5/@tailwindcss/vite/4.3.5") return;
      project.validateEnvironment(() => versions() === baseline);
      ready = true;
    } catch {
      return;
    }
  }
  function capture(id: string, code: string) {
    if (!ready || project.byPath.get(id) !== source) return;
    if (css && css !== code) project.invalidateBuild();
    css = code;
  }
  function snapshot(): Utilities | undefined {
    if (!ready || !css.startsWith("/*! tailwindcss v4.3.5 ")) return;
    // Support an explicit, closed scan root. Additional directives, plugins and
    // custom rules need their own provenance before a token can be proposed.
    const input =
      /^\s*@import\s+"tailwindcss\/utilities\.css"\s+layer\(utilities\)\s+source\(none\)(?:\s+prefix\(([a-z]+)\))?\s*;\s*@source\s+"(\.\/[\w./-]+\.[jt]sx?)"\s*;\s*@theme(?:\s+prefix\(([a-z]+)\))?\s*\{([^{}]+)\}\s*$/.exec(
        text,
      );
    if (!input || input[1] !== input[3]) return;
    const scan = posix.join(posix.dirname(file), input[2]);
    const breakpoints: Record<string, number> = Object.create(null);
    let scale = 0;
    for (const declaration of input[4].split(";")) {
      if (!declaration.trim()) continue;
      const match =
        /^\s*--(spacing|breakpoint-([a-z][a-z0-9]*))\s*:\s*([1-9]\d*)px\s*$/.exec(
          declaration,
        );
      if (!match) return;
      if (match[1] === "spacing") {
        if (scale) return;
        scale = Number(match[3]);
      } else {
        if (match[2] in breakpoints) return;
        breakpoints[match[2]] = Number(match[3]);
      }
    }
    if (!scale) return;
    return {
      file,
      css,
      compiler: {
        version: "4.3.5",
        plugin: "@tailwindcss/vite:4.3.5",
        scan,
        prefix: input[1] ?? "",
        scale,
        breakpoints,
        digest: createHash("sha256").update(css).digest("hex"),
        inputs: [source!.revision, ...project.inputs.map((s) => s.revision)],
      },
    };
  }
  return { configure, capture, snapshot };
}

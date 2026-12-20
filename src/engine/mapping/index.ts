import { randomUUID } from "node:crypto";
import type { Page } from "playwright-core";
import type {
  Binding,
  Frame,
  Id,
  InstanceId,
  MappingPort,
  Observation,
  Point,
  Property,
  Scope,
  SessionId,
} from "../../../contracts/Quil-Engine-Contract";
import { openSources } from "../project/sources.ts";
import { developmentPlugin } from "../runtime/instrument.ts";
import { openProbe, type Evidence } from "../inspection/browser.ts";
import { resolveBinding, requireShared, version } from "./binding.ts";
import { attempt, refuse } from "./result.ts";
import { bridgeReply } from "../runtime/bridge.ts";

const properties = [
  "width",
  "height",
  "border-radius",
  "padding",
  "justify-self",
  "text",
];
const stale = () =>
  refuse("STALE_TARGET", "Selection, document or style context changed.");
const invalid = () =>
  refuse(
    "INVALID_INPUT",
    "Invalid mapping request.",
    "Check the requested property, coordinates and scope.",
  );
const fingerprint = (data: Evidence) => JSON.stringify(data);
function freeze<T>(value: T): T {
  if (value && typeof value === "object") {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
}
function checkScope(property: Property, scope: Scope) {
  if (!properties.includes(property) || !["instance", "shared"].includes(scope))
    invalid();
}

/** Host-side tool for one approved Vite app. No launch, IPC or write privileges. */
export function createMapper(root: string, files: readonly string[]) {
  return attempt("project", () => {
    const project = openSources(root, files);
    const { plugin, sites, nonce, invocationCandidates, clear } =
      developmentPlugin(project);
    let connection = 0;
    function attach(page: Page, origin: string) {
      return attempt("runtime", async () => {
        project.check();
        let url: URL;
        try {
          url = new URL(origin);
        } catch {
          return invalid();
        }
        if (
          origin !== url.origin ||
          url.protocol !== "http:" ||
          !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
          new URL(page.url()).origin !== origin
        )
          refuse(
            "TRUST_REQUIRED",
            "Expected the approved loopback Vite origin.",
            "Connect to the trusted project server.",
            "runtime",
          );
        const styles = Array.from(project.byPath)
          .filter(([, s]) => s.file.endsWith(".css"))
          .map(([viteId, s]) => ({ viteId, file: s.file, text: s.text }));
        const handle = await bridgeReply(
          page.evaluateHandle(openProbe, { origin, nonce, styles }),
        );
        if (!(await bridgeReply(handle.evaluate((fn) => !!fn)))) {
          await handle.dispose();
          refuse(
            "BRIDGE_UNAVAILABLE",
            "The document did not identify this Vite session.",
            "Reload with the matching development plugin.",
            "runtime",
          );
        }
        project.check();
        const token = ++connection;
        const session = randomUUID() as SessionId,
          document = randomUUID() as Frame["document"];
        let generation = 0;
        let current: { observation: Observation; data: Evidence } | undefined;
        let review:
          { id: string; binding: Binding; confirmed: boolean } | undefined;
        const reset = () => {
          generation++;
          current = undefined;
          review = undefined;
        };
        async function capture(
          input: { point: Point } | { instance: string },
          epoch: number,
        ) {
          if (token !== connection || epoch !== generation) return stale();
          project.check();
          let data: Evidence | null;
          try {
            data = await bridgeReply(
              handle.evaluate((fn, arg) => fn!(arg), input),
            );
          } catch (error) {
            if (epoch === generation) reset();
            throw error;
          }
          project.check();
          if (token !== connection || epoch !== generation) return stale();
          return data;
        }
        function select(point: Point) {
          return attempt("inspection", async () => {
            reset();
            if (
              !point ||
              typeof point !== "object" ||
              Object.keys(point).sort().join(",") !== "x,y" ||
              ![point.x, point.y].every(Number.isFinite)
            )
              return invalid();
            const epoch = generation;
            const data = await capture({ point }, epoch);
            if (epoch !== generation || token !== connection) return stale();
            if (!data) return null;
            const site = sites.get(data.site ?? "");
            const frame: Frame = {
              project: project.project,
              session,
              document,
              generation,
              viewport: data.viewport as Id<"viewport">,
            };
            const observation: Observation = freeze({
              target: {
                frame,
                instance: data.instance as InstanceId,
                site: site?.id ?? null,
              },
              bounds: data.bounds,
              computed: data.computed,
              text: data.text,
              parent: data.parent as InstanceId | null,
              cell: null,
            });
            current = { observation, data };
            const jsx =
              site && site.tag === data.tag
                ? {
                    ...version(site.source),
                    component: site.component,
                    invocationCandidates: invocationCandidates(site),
                    opening: { ...site.opening },
                  }
                : null;
            return { observation, jsx };
          });
        }
        async function refresh(observation: Observation) {
          if (!current || current.observation !== observation) return stale();
          const selection = current;
          const latest = await capture(
            { instance: selection.data.instance },
            observation.target.frame.generation,
          );
          if (
            selection !== current ||
            token !== connection ||
            !latest ||
            fingerprint(latest) !== fingerprint(selection.data)
          ) {
            if (current === selection) reset();
            return stale();
          }
          return latest;
        }
        async function bind(
          observation: Observation,
          property: Property,
          scope: Scope,
        ): Promise<Binding> {
          checkScope(property, scope);
          const data = await refresh(observation);
          const binding = resolveBinding(
            observation,
            property,
            scope,
            data,
            sites.get(data.site ?? ""),
            project.sources,
          );
          // Discard any result that went stale while computing the binding.
          await refresh(observation);
          return freeze(binding);
        }
        // Explicit, single-use approval to inspect a shared binding. Never an edit grant.
        function reviewShared(observation: Observation, property: Property) {
          return attempt("mapping", async () => {
            const binding = await bind(observation, property, "shared");
            review = { id: randomUUID(), binding, confirmed: false };
            return {
              id: review.id,
              affected: binding.affected,
              summary: binding.impactSummary,
            };
          });
        }
        function confirmShared(id: string) {
          return attempt("mapping", async () => {
            const request = review;
            if (!current || !request || request.id !== id || request.confirmed)
              return requireShared();
            await refresh(current.observation);
            if (request !== review || request.confirmed) return requireShared();
            request.confirmed = true;
          });
        }
        const mapping: MappingPort = {
          invalidate(id, file) {
            project.invalidate(id, file);
          },
          resolve(observation, property, scope) {
            return attempt("mapping", async () => {
              const approved = review?.confirmed ? review : undefined;
              const binding = await bind(observation, property, scope);
              if (scope === "shared") {
                if (!approved || approved !== review) return requireShared();
                review = undefined;
                if (
                  JSON.stringify(approved.binding) !== JSON.stringify(binding)
                )
                  return requireShared();
              }
              return binding;
            });
          },
        };
        return {
          select,
          mapping,
          reviewShared,
          confirmShared,
          async detach() {
            reset();
            if (token === connection) connection++;
            await handle.dispose();
          },
        };
      });
    }
    return {
      plugin,
      attach,
      project: project.project,
      close() {
        connection++;
        clear();
        project.close();
      },
    };
  });
}

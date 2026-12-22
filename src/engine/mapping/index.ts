import { inspectGenerated } from "./css-in-js.ts";
import { callerTrace, committedMount } from "./callers.ts";
import { traceWidth } from "./tailwind.ts";
import { explain } from "./styles.ts";
import { randomUUID } from "node:crypto";
import type { WebContents } from "electron";
import { chromiumProbe } from "../inspection/chromium.ts";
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
export function createMapper(
  root: string,
  files: readonly string[],
  buildInputs: readonly string[] = [],
  options: {
    styles?: boolean;
    tailwind?: string;
    react?: boolean;
    cssInJs?: boolean;
    lease?: ReturnType<import("../project/registry.ts").Registry["lease"]>;
  } = {},
) {
  return attempt("project", () => {
    const project = openSources(
      root,
      files,
      buildInputs,
      options.styles === true,
      options.lease,
    );
    const {
      plugin,
      modules,
      utilities,
      callers,
      sites,
      nonce,
      invocationCandidates,
      clear,
      trackTransform,
      traceFor,
    } = developmentPlugin(
      project,
      options.styles === true,
      options.tailwind,
      options.react === true,
      options.cssInJs === true,
    );
    let connection = 0;
    let release: (() => void | Promise<void>) | undefined;
    async function browserProbe(
      page: Page,
      config: Omit<Parameters<typeof openProbe>[0], "live">,
    ) {
      const handle = await bridgeReply(
        page.evaluateHandle(
          openProbe as (input: typeof config) => ReturnType<typeof openProbe>,
          config,
        ),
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
      return {
        capture: (arg: { point: Point } | { instance: string }) =>
          config.cssInJs
            ? bridgeReply(
                handle.evaluate((fn, input) => JSON.stringify(fn!(input)), arg),
              ).then((json): Evidence | null => JSON.parse(json))
            : bridgeReply(handle.evaluate((fn, input) => fn!(input), arg)),
        dispose: () => handle.dispose(),
      };
    }
    function connect(
      target: { page: Page } | { wc: WebContents },
      origin: string,
    ) {
      return attempt("runtime", async () => {
        project.check();
        if ("wc" in target && target.wc.isDestroyed())
          refuse("BRIDGE_UNAVAILABLE", "The preview is closed.");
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
          new URL("page" in target ? target.page.url() : target.wc.getURL())
            .origin !== origin
        )
          refuse(
            "TRUST_REQUIRED",
            "Expected the approved loopback Vite origin.",
            "Connect to the trusted project server.",
            "runtime",
          );
        const sheets = modules?.snapshot();
        const output = utilities?.snapshot();
        const styles = Array.from(project.byPath)
          .filter(([, s]) => s.file.endsWith(".css"))
          .map(([viteId, s]) => ({
            viteId,
            file: s.file,
            text:
              output?.file === s.file
                ? output.css
                : (sheets?.get(s.file)?.text ?? s.text),
          }));
        const config = {
          origin,
          nonce,
          styles,
          traceStyles: !!modules || !!utilities || !!options.cssInJs,
          cssInJs: !!options.cssInJs,
        };
        const token = ++connection;
        const previous = release;
        release = undefined;
        await previous?.();
        if (token !== connection) return stale();
        const probe =
          "page" in target
            ? await browserProbe(target.page, config)
            : await chromiumProbe(target.wc, config);
        try {
          project.check();
          if (token !== connection) return stale();
          release = probe.dispose;
        } finally {
          if (release !== probe.dispose) await probe.dispose();
        }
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
            data = await probe.capture(input);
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
                    trace: structuredClone(site.trace),
                    invocationCandidates: invocationCandidates(site),
                    opening: { ...site.opening },
                  }
                : null;
            return {
              observation,
              jsx,
              chromium: data.chromium ? freeze(data.chromium) : undefined,
              scopeEvidence: freeze({
                mountedAtSite: data.repeated.length,
                instance: site
                  ? "A mounted site does not prove caller isolation."
                  : "Original JSX site unavailable.",
                page: "Page ownership and hidden routes have not been verified.",
                global:
                  "Project-wide consumers and overrides have not been verified.",
                readOnly: true,
              }),
            };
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
            [...project.sources, ...project.inputs],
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
          displaySample(observation: Observation, sample: string | null) {
            return attempt("mapping", async () => {
              if (
                sample !== null &&
                (typeof sample !== "string" || sample.length > 4096)
              )
                return invalid();
              const data = await refresh(observation);
              const site = sites.get(data.site ?? "");
              if (!site || site.tag !== data.tag)
                return refuse(
                  "UNMAPPED",
                  "No verified JSX for this display sample.",
                );
              return freeze({
                previewOnly: true,
                text: sample ?? data.text,
                closest: {
                  ...version(site.source),
                  opening: { ...site.opening },
                },
              });
            });
          },
          cssInJsWidth(observation: Observation) {
            return attempt("mapping", async () => {
              const data = await refresh(observation);
              const result = inspectGenerated(
                data,
                sites.get(data.site ?? ""),
                sites,
                callers,
              );
              await refresh(observation);
              return freeze(result);
            });
          },
          componentMount(observation: Observation) {
            return attempt("mapping", async () => {
              const data = await refresh(observation);
              const result = committedMount(
                data,
                sites.get(data.site ?? ""),
                callers,
              );
              await refresh(observation);
              return freeze(result);
            });
          },
          reactCaller(
            observation: Observation,
            property: "text" | "className",
          ) {
            return attempt("mapping", async () => {
              if (property !== "text" && property !== "className")
                return invalid();
              const data = await refresh(observation);
              const result = callerTrace(
                data,
                sites.get(data.site ?? ""),
                callers,
                property,
              );
              await refresh(observation);
              return freeze(result);
            });
          },
          tailwindWidth(observation: Observation, next: number) {
            return attempt("mapping", async () => {
              if (!Number.isSafeInteger(next) || next <= 0 || next > 100000)
                return invalid();
              const data = await refresh(observation);
              let site = sites.get(data.site ?? "");
              const caller =
                site && !site.classes && callers
                  ? callerTrace(data, site, callers, "className")
                  : undefined;
              if (caller && site) {
                if (caller.kind !== "literal")
                  return refuse(
                    "DYNAMIC_SOURCE",
                    "The class is not a direct caller literal.",
                  );
                const source = project.sources.find(
                  (s) =>
                    s.file === caller.value.file &&
                    s.revision === caller.value.revision,
                );
                if (!source) return stale();
                site = {
                  ...site,
                  source,
                  classes: { start: caller.value.start, end: caller.value.end },
                };
              }
              const result = {
                ...traceWidth(data, site, output, next),
                selected: data.contexts?.[data.instance]?.domId,
                route: data.route,
                viewport: JSON.parse(data.viewport)[0],
                caller,
              };
              await refresh(observation);
              return freeze(result);
            });
          },
          explainStyle(
            observation: Observation,
            property: Property,
            inventory?: import("./styles.ts").Inventory,
          ) {
            return attempt("mapping", async () => {
              checkScope(property, "instance");
              if (!modules || !sheets || property === "text")
                return refuse(
                  "UNSUPPORTED",
                  "Enable style inspection for CSS properties.",
                );
              const data = await refresh(observation);
              const result = explain(
                data,
                property,
                project.sources,
                sheets,
                inventory,
              );
              await refresh(observation);
              return freeze(result);
            });
          },
          mapping,
          reviewShared,
          confirmShared,
          async detach() {
            reset();
            if (token === connection) {
              connection++;
              release = undefined;
              await probe.dispose();
            }
          },
        };
      });
    }
    const dispose = async () => {
      connection++;
      const stop = release;
      release = undefined;
      clear();
      project.close();
      await stop?.();
    };
    const detach = options.lease?.onClose(dispose);
    return {
      plugin,
      sourceIdentity: options.lease?.resolve,
      trackTransform,
      traceFor,
      attach: (page: Page, origin: string) => connect({ page }, origin),
      attachElectron: (wc: WebContents, origin: string) =>
        connect({ wc }, origin),
      project: project.project,
      close() {
        detach?.();
        return dispose();
      },
    };
  });
}

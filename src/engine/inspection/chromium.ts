import type { WebContents } from "electron";
import { randomUUID } from "node:crypto";
import { bridgeReply } from "../runtime/bridge.ts";
import { refuse } from "../mapping/result.ts";
import { openProbe, type Evidence } from "./browser.ts";

type Range = {
  startLine: number;
  startColumn: number;
  endLine: number;
  endColumn: number;
};
interface Style {
  cssProperties: {
    name: string;
    value: string;
    important?: boolean;
    disabled?: boolean;
    parsedOk?: boolean;
    range?: Range;
  }[];
}
interface Match {
  matchingSelectors: number[];
  rule: {
    origin: string;
    styleSheetId?: string;
    selectorList: { selectors: { text: string; range?: Range }[] };
    layers?: { text: string }[];
    media?: { text: string }[];
    scopes?: unknown[];
    style: Style;
  };
}
interface Matched {
  inlineStyle?: Style;
  matchedCSSRules: Match[];
  inherited: { inlineStyle?: Style; matchedCSSRules: Match[] }[];
}

function summarize({
  inlineStyle,
  matchedCSSRules,
}: Omit<Matched, "inherited">) {
  return {
    inline: inlineStyle?.cssProperties ?? [],
    rules: matchedCSSRules
      .filter(({ rule }) => rule.origin !== "user-agent")
      .map(({ rule, matchingSelectors }) => ({
        origin: rule.origin,
        sheet: rule.styleSheetId,
        selectors: matchingSelectors.map((i) => rule.selectorList.selectors[i]),
        layers: rule.layers?.map((l) => l.text) ?? [],
        conditions: rule.media?.map((m) => m.text) ?? [],
        scoped: !!rule.scopes?.length,
        properties: rule.style.cssProperties.filter(
          (p) => !p.disabled && p.parsedOk !== false,
        ),
      })),
  };
}
export interface ChromiumEvidence {
  frame: string;
  backendNodeId: number;
  files: Record<string, string>;
  revision: number;
  matched: ReturnType<typeof summarize>;
  inherited: ReturnType<typeof summarize>[];
  computed: Record<string, string>;
}
const disconnected = () =>
  refuse(
    "BRIDGE_UNAVAILABLE",
    "The approved preview document is unavailable.",
    "Reconnect to the trusted preview and reselect the element.",
    "inspection",
  );
const staleNode = () =>
  refuse(
    "STALE_TARGET",
    "The selected node or stylesheet changed during inspection.",
  );
type Input = Parameters<NonNullable<ReturnType<typeof openProbe>>>[0];

// The trusted desktop host owns the transport. No CDP commands or handles
// cross into project scripts. The isolated world only receives the DOM probe.
export async function chromiumProbe(
  wc: WebContents,
  config: Parameters<typeof openProbe>[0],
) {
  if (wc.isDestroyed()) return disconnected();
  const dbg = wc.debugger;
  if (dbg.isAttached())
    refuse(
      "BUSY",
      "A debugger already owns this preview.",
      "Disconnect the other debugger before attaching.",
      "runtime",
    );
  const group = "quil-" + randomUUID();
  let disposed = false,
    revision = 0;
  const files = new Map<string, string | null>();
  function changed(_event: unknown, method: string) {
    if (
      [
        "CSS.styleSheetAdded",
        "CSS.styleSheetRemoved",
        "CSS.styleSheetChanged",
        "CSS.mediaQueryResultChanged",
      ].includes(method)
    ) {
      revision++;
      files.clear();
    }
    if (method === "DOM.documentUpdated") dispose();
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    dbg.off("message", changed);
    dbg.off("detach", dispose);
    wc.off("destroyed", dispose);
    wc.off("did-start-navigation", navigating);
    // Detach releases the object group, domains and isolated context handles.
    if (!wc.isDestroyed() && dbg.isAttached()) dbg.detach();
  }
  function navigating(event: { isMainFrame: boolean }) {
    if (event.isMainFrame) dispose();
  }
  async function command(method: string, params: Record<string, unknown> = {}) {
    if (disposed || wc.isDestroyed() || !dbg.isAttached())
      return disconnected();
    const value = await bridgeReply(
      Promise.resolve().then(() => {
        if (disposed) throw Error("Detached");
        return dbg.sendCommand(method, params);
      }),
    );
    if (disposed || value?.exceptionDetails) return disconnected();
    return value;
  }
  try {
    dbg.attach();
  } catch {
    return disconnected();
  }
  dbg.on("message", changed);
  dbg.on("detach", dispose);
  wc.on("destroyed", dispose);
  wc.on("did-start-navigation", navigating);
  try {
    const { frameTree } = await command("Page.getFrameTree");
    const frame = frameTree.frame.id;
    if (new URL(frameTree.frame.url).origin !== config.origin)
      return disconnected();
    const { executionContextId } = await command("Page.createIsolatedWorld", {
      frameId: frame,
      worldName: group,
    });
    const { result } = await command("Runtime.callFunctionOn", {
      executionContextId,
      functionDeclaration: openProbe.toString(),
      arguments: [{ value: config }],
      objectGroup: group,
    });
    const objectId = result.objectId;
    if (!objectId) return disconnected();
    await command("DOM.enable");
    await command("DOM.getDocument");
    await command("CSS.enable");
    async function capture(input: Input): Promise<Evidence | null> {
      const at = revision;
      const reply = await command("Runtime.callFunctionOn", {
        objectId,
        functionDeclaration: "function(input){return this(input)}",
        arguments: [{ value: input }],
        returnByValue: true,
      });
      const data: Evidence | null = reply.result.value;
      if (!data) return null;
      const ref = await command("Runtime.callFunctionOn", {
        objectId,
        functionDeclaration: "function(id){return this.locate(id)}",
        arguments: [{ value: data.instance }],
        objectGroup: group,
      });
      const nodeRef = ref.result.objectId;
      if (!nodeRef) return staleNode();
      try {
        const { nodeId } = await command("DOM.requestNode", {
          objectId: nodeRef,
        });
        if (!nodeId) return staleNode();
        const { node } = await command("DOM.describeNode", {
          nodeId,
          depth: 0,
        });
        if (node.frameId || node.localName !== data.tag) return staleNode();
        const matched: Matched = await command("CSS.getMatchedStylesForNode", {
          nodeId,
        });
        const { computedStyle } = await command("CSS.getComputedStyleForNode", {
          nodeId,
        });
        const computed: Record<string, string> = {};
        for (const { name, value } of computedStyle) {
          if (
            [
              "width",
              "height",
              "padding-left",
              "border-top-left-radius",
              "justify-self",
              "writing-mode",
            ].includes(name)
          )
            computed[name] = value;
        }
        const mapped: Record<string, string> = {};
        const current = summarize(matched);
        const ancestors = matched.inherited.map(summarize);
        for (const { rules } of [current, ...ancestors]) {
          for (const { sheet } of rules) {
            if (!sheet) continue;
            if (!files.has(sheet)) {
              const { text } = await command("CSS.getStyleSheetText", {
                styleSheetId: sheet,
              });
              const matches = config.styles.filter((s) => s.text === text);
              if (at !== revision) return staleNode();
              files.set(sheet, matches.length === 1 ? matches[0].file : null);
            }
            const file = files.get(sheet);
            if (file) mapped[sheet] = file;
          }
        }
        if (
          computed.width !== data.computed.width ||
          computed.height !== data.computed.height
        )
          return staleNode();
        // Check identity again after the asynchronous CDP calls.
        const alive = await command("Runtime.callFunctionOn", {
          objectId,
          functionDeclaration:
            "function(id,node){return node.isConnected && this.locate(id)===node}",
          arguments: [{ value: data.instance }, { objectId: nodeRef }],
          returnByValue: true,
        });
        if (!alive.result.value || at !== revision) return staleNode();
        data.chromium = {
          frame,
          backendNodeId: node.backendNodeId,
          revision,
          files: mapped,
          matched: current,
          inherited: ancestors,
          computed,
        };
        return data;
      } finally {
        if (!disposed)
          await command("Runtime.releaseObject", { objectId: nodeRef });
      }
    }
    return {
      async capture(input: Input) {
        try {
          return await capture(input);
        } catch (error) {
          if (
            error instanceof Error &&
            "fault" in error &&
            (error.fault as { code: string }).code === "TIMEOUT"
          )
            dispose();
          throw error;
        }
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}

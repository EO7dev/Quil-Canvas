import { hybridTools } from "./hybrid.mjs";
import { scenarioTools } from "./scenarios.mjs";
import { layoutTools } from "./layout-tools.mjs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
// Shared dispatch for standalone stdio and the authenticated connector bridge.
export function agentTools(
  host,
  flag,
  input = process.stdin,
  output = process.stdout,
) {
  const server = new McpServer({ name: "quil", version: "0.12.0" });
  const transport = new StdioServerTransport(input, output, {
    maxBufferSize: 1048576,
  });
  const empty = {};
  const mapping = {
    instance: z.uuid(),
    property: z.enum([
      "width",
      "height",
      "border-radius",
      "padding",
      "justify-self",
      "text",
    ]),
  };
  const followup = { ...mapping, trace: z.string().regex(/^[a-f0-9]{64}$/) };
  const tools = {
    ...(flag === "--hybrid" ? hybridTools : {}),
    explain_property: [
      "Check source resolution and mounted impact. No source or write permission.",
      mapping,
    ],
    get_edit_scopes: [
      "Recheck the current mounted scope against a trace.",
      followup,
    ],
    get_impact: [
      "Recount mounted consumers if the trace is current.",
      followup,
    ],
    ...scenarioTools,
    ...layoutTools,
    get_selection: [
      "Read a redacted live selection or null. No form values or text.",
      empty,
    ],
    inspect_element: [
      "Recheck the selected mounted instance.",
      { instance: z.uuid() },
    ],
    get_view_context: [
      "Read viewport and opaque route, document and revision identities.",
      empty,
    ],
    highlight_element: [
      "Temporarily outline the current selection without moving focus.",
      { instance: z.uuid() },
    ],
    connect: [
      "Use the project selected by the user in the paired studio. Reconnect after reselection.",
      empty,
    ],
    get_capabilities: ["Inspect permission mode and runtime support.", empty],
    get_context: [
      "List indexed revisions. Plugin options are available only for live adapters. For external Vite, combine all options.files pages and use quilVite(options) in development only.",
      { offset: z.number().int().min(0).max(50000).optional() },
    ],
    register_runtime: [
      "Attach a supported, source-matched 127.0.0.1 origin. Open connected preview in the studio.",
      { origin: z.string().max(64) },
    ],
    begin_change: [
      "Reserve one indexed path against its SHA-256 revision for five minutes.",
      {
        path: z.string().min(1).max(4096),
        revision: z.string().regex(/^[a-f0-9]{64}$/),
      },
    ],
    submit_patch: [
      "Consume a reservation and atomically replace the entire UTF-8 file. Inspect disk on uncertain outcomes. Never blindly retry.",
      { change: z.uuid(), content: z.string().max(524288) },
    ],
    verify: [
      "Check health, or queue a saved change with a mounted appearance and poll by change alone within six seconds.",
      {
        change: z.uuid().optional(),
        appearance: z
          .strictObject({
            instance: z.uuid(),
            width: z.number().int().positive().max(10000),
            inline: z.boolean().optional(),
            className: z.string().min(1).max(256).optional(),
            variable: z
              .string()
              .regex(/^--[\w-]+$/)
              .max(128)
              .optional(),
            peers: z
              .array(
                z.strictObject({
                  instance: z.uuid(),
                  width: z.number().int().positive().max(10000),
                }),
              )
              .max(32)
              .optional(),
          })
          .optional(),
      },
    ],
    get_conflicts: ["List failed promotions in the current connection.", empty],
    get_status: ["Inspect current runtime and owner.", empty],
    disconnect: [
      "Release agent reservations and forget the project. Leave the preview running.",
      empty,
    ],
  };
  for (const [name, [description, schema]] of Object.entries(tools)) {
    if (flag === "--hybrid" && ["begin_change", "submit_patch"].includes(name))
      continue;
    server.registerTool(
      "quil." + name,
      { description, inputSchema: z.strictObject(schema) },
      async (args) => {
        try {
          const value = await host.agent(name, args);
          return { content: [{ type: "text", text: JSON.stringify(value) }] };
        } catch (error) {
          return {
            isError: true,
            content: [
              {
                type: "text",
                text: error.reason ?? error.fault?.code ?? "CHECK_WORKSPACE",
              },
            ],
          };
        }
      },
    );
  }
  return { server, transport };
}

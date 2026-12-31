import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { availableTools, ToolError, type ToolContext } from "./tools.ts";

const json = (value: unknown) => [{ type: "text" as const, text: JSON.stringify(value) }];

/** Serves one MCP request. The caller has already been identified; tools they may not use are not even listed. */
export function handleMcp(request: Request, context: ToolContext): Promise<Response> {
  const handler = createMcpHandler(() => {
    const server = new McpServer({ name: "panel-ceramika-buddy", version: "0.1.0" });
    for (const tool of availableTools(context)) {
      server.registerTool(tool.name, { title: tool.label, description: tool.description, inputSchema: tool.schema, annotations: { readOnlyHint: true, openWorldHint: false } }, async (args: unknown) => {
        try {
          return { content: json(await tool.run(context, args as never)) };
        } catch (error) {
          if (!(error instanceof ToolError)) console.error(`${tool.name} failed:`, error);
          return { isError: true, content: json({ error: error instanceof ToolError ? error.message : "Narzędzie chwilowo nie działa." }) };
        }
      });
    }
    return server;
  });
  return handler.fetch(request);
}

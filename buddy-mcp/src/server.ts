import { createServer } from "node:http";
import { localhostHostValidation, localhostOriginValidation, toNodeHandler } from "@modelcontextprotocol/node";
import { app } from "./app.ts";
import { LLM, PORT, SITES } from "./config.ts";

const handler = toNodeHandler({ fetch: app });
// Stop other websites open in the browser from reaching this server.
const validHost = localhostHostValidation();
const validOrigin = localhostOriginValidation();

createServer((req, res) => {
  if (validHost(req, res) && validOrigin(req, res)) void handler(req, res);
}).listen(PORT, "127.0.0.1", () => {
  console.log(`Buddy: http://127.0.0.1:${PORT}  (LLM: ${LLM.model} at ${LLM.baseUrl})`);
  for (const id of Object.keys(SITES)) console.log(`MCP:   http://127.0.0.1:${PORT}/mcp/${id}`);
});

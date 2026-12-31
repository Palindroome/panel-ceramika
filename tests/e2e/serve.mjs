// Serves a static export on a free port, because `next start` does not support `output: "export"`.
//   node tests/e2e/serve.mjs <folder>
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, resolve } from "node:path";

const root = resolve(process.argv[2]);
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".txt": "text/plain; charset=utf-8", ".svg": "image/svg+xml", ".woff2": "font/woff2" };

const server = createServer(async (request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, "http://x").pathname));
  const file = join(root, path.endsWith("/") ? `${path}index.html` : path);
  const content = await readFile(file).catch(() => null);
  response.writeHead(content ? 200 : 404, { "content-type": types[extname(file)] ?? "application/octet-stream" });
  response.end(content);
});
server.listen(0, "127.0.0.1", () => console.log(`Serving on port ${server.address().port}`));

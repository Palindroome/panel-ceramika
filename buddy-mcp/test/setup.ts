import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Viewer } from "../src/types.ts";

// Import this first: the modules under test read these when they load.
process.env.BUDDY_DATA_DIR = mkdtempSync(join(tmpdir(), "buddy-test-"));
process.env.BUDDY_TODAY = "2026-12-20";
// The evaluation talks to a real model; the tests never do.
if (!process.argv[1]?.endsWith("eval.ts")) process.env.LLM_BASE_URL = "http://llm.test/v1";

const { app } = await import("../src/app.ts");

export const S = "przykladowa";
export const member: Viewer = { id: "celina", name: "Celina Testowa", studioId: S, role: "member" };

export async function call(method: string, path: string, options: { token?: string; body?: unknown } = {}) {
  const response = await app(
    new Request(`http://localhost${path}`, {
      method,
      headers: { "content-type": "application/json", ...(options.token ? { authorization: `Bearer ${options.token}` } : {}) },
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    }),
  );
  return { status: response.status, data: (await response.json()) as any };
}

export const OWNER = "demo-owner-przykladowa";

/** Imports the made-up site and approves every page. */
export async function publishSample() {
  const { data } = await call("POST", "/api/studio/import", { token: OWNER });
  return (await call("PATCH", "/api/studio/docs", { token: OWNER, body: { ids: data.docs.map((d: { id: string }) => d.id), status: "approved" } })).data;
}

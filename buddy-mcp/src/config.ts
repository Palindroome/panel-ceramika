import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Studio } from "./types.ts";

export const ROOT = join(import.meta.dirname, "..");
export const DATA_DIR = process.env.BUDDY_DATA_DIR ?? join(ROOT, "data");
export const PORT = Number(process.env.BUDDY_PORT ?? 8787);

export type SiteConfig = Omit<Studio, "id"> & { source: "download" | "fixture"; offerCategory: string; skipPages: string[] };
export const SITES: Record<string, SiteConfig> = JSON.parse(readFileSync(join(ROOT, "sites.json"), "utf8"));

export function siteDir(studioId: string): string {
  return SITES[studioId].source === "fixture" ? join(ROOT, "fixtures", "site") : join(ROOT, "data", "raw", studioId);
}

/** Any OpenAI-compatible endpoint. LLM_EXTRA_BODY carries provider-specific fields, e.g. how to turn thinking on. */
export const LLM = {
  baseUrl: process.env.LLM_BASE_URL ?? "http://127.0.0.1:8000/v1",
  model: process.env.LLM_MODEL ?? "buddy-llm",
  apiKey: process.env.LLM_API_KEY ?? "",
  extraBody: JSON.parse(process.env.LLM_EXTRA_BODY ?? '{"chat_template_kwargs":{"enable_thinking":true}}') as Record<string, unknown>,
};

/** Today in Poland as an ISO day. BUDDY_TODAY pins it for tests. */
export const today = () => process.env.BUDDY_TODAY ?? new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Warsaw" });

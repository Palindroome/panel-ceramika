import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR, SITES, siteDir } from "./config.ts";
import { readSite } from "./import-site.ts";
import type { Doc, StudioState } from "./types.ts";

const EMPTY: StudioState = { fetchedAt: null, importedAt: null, docs: [], offers: [], settings: { enabled: true, disabledTools: [] }, questions: [], conversations: [] };

/** One JSON file per studio. Stands in for the database tables the studio page will need later. */
const fileOf = (studioId: string) => join(DATA_DIR, "studios", `${studioId}.json`);

export function readStudio(studioId: string): StudioState {
  const saved = existsSync(fileOf(studioId)) ? JSON.parse(readFileSync(fileOf(studioId), "utf8")) : {};
  return { ...structuredClone(EMPTY), ...saved };
}

/** Reads, changes and writes in one synchronous step, so concurrent requests can't overwrite each other. */
export function updateStudio(studioId: string, change: (state: StudioState) => void): StudioState {
  const state = readStudio(studioId);
  change(state);
  const file = fileOf(studioId);
  mkdirSync(join(DATA_DIR, "studios"), { recursive: true });
  writeFileSync(`${file}.tmp`, JSON.stringify(state, null, 1));
  renameSync(`${file}.tmp`, file);
  return state;
}

/** Imports the downloaded copy. New or changed pages become drafts; the owner's other decisions and edits stay. */
export function importSite(studioId: string): StudioState {
  const site = readSite(siteDir(studioId), SITES[studioId]);
  return updateStudio(studioId, (state) => {
    const before = new Map(state.docs.map((d) => [d.id, d]));
    state.docs = site.docs.map((doc): Doc => {
      const old = before.get(doc.id);
      const unchanged = old?.sourceText === doc.sourceText && old.title === doc.title;
      return { ...doc, editedText: old?.editedText ?? null, status: unchanged ? old.status : "draft" };
    });
    state.offers = site.offers;
    state.fetchedAt = site.fetchedAt;
    state.importedAt = new Date().toISOString();
  });
}

export const docText = (doc: Doc) => doc.editedText ?? doc.sourceText;

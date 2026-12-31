import { DEMO_TOKENS, demoPanel } from "../fixtures/panel.ts";
import { SITES, today } from "./config.ts";
import { docText, readStudio } from "./store.ts";
import type { Viewer } from "./types.ts";

/**
 * Answers the panel's own database queries with the made-up data Buddy uses, so the real screens can be compared
 * with its answers. Read-only, and only the parts of PostgREST the panel needs.
 */
type Row = Record<string, unknown>;

function tables(viewer: Viewer): Record<string, Row[]> {
  const { studioId, id } = viewer;
  const panel = demoPanel(today());
  const state = readStudio(studioId);
  const isOwner = viewer.role === "owner";
  const studio = (rows: Row[]) => rows.filter((r) => r.pracownia_id === studioId);
  const own = (rows: Row[], column = "czlonek_id") => studio(rows).filter((r) => isOwner || r[column] === id);
  const people = Object.values(DEMO_TOKENS).map((v): Row => ({
    id: v.id, pracownia_id: v.studioId, imie: v.name, rola: v.role === "owner" ? "wlasciciel" : "czlonek", email: `${v.id}@example.com`,
    telefon: "", komentarz: "", abonament: v.role === "owner" ? "" : "Open", waznosc_abonamentu: null, saldo: 0, punkty: 0, uprawnienia: {}, avatar_url: null, created_at: `${today()}T08:00:00`,
  }));
  return {
    profile: own(people, "id"),
    profile_public: studio(people).map(({ id, pracownia_id, imie, avatar_url }) => ({ id, pracownia_id, imie, avatar_url })),
    pracownie: [{ id: studioId, nazwa: SITES[studioId].name, strona_www: SITES[studioId].website, kod_zaproszenia: "TEST0000", kod_pracownika: "TEST0001", logo_url: null, miejscowosc: null, oferta: null, created_at: `${today()}T08:00:00` }],
    prace: own(panel.prace),
    wypaly: own(panel.wypaly),
    oplaty: own(panel.oplaty),
    zapisy_warsztaty: own(panel.zapisy_warsztaty),
    cennik: studio(panel.cennik),
    szkliwa_cennik: studio(panel.szkliwa_cennik),
    warsztaty: studio(panel.warsztaty),
    // The wiki shows the pages Buddy may use, so its sources can be checked there too.
    tresci: state.docs.filter((d) => d.status === "approved").map((d, i) => ({ id: i + 1, typ: d.type === "blog" ? "tutorial" : "instrukcja", tytul: d.title, opis: docText(d).slice(0, 140), body: docText(d) })),
    pytania: state.questions.filter((q) => isOwner || q.authorId === id).map((q) => ({ id: q.id, autor_id: q.authorId, tresc: q.text, odpowiedz: null, status: "otwarte", created_at: q.createdAt })),
  };
}

/** Which column of a row points at an embedded table, e.g. wypaly?select=*,prace(tytul). */
const FOREIGN_KEYS: Record<string, string[]> = { prace: ["praca_id"], profile: ["czlonek_id", "autor_id"], warsztaty: ["warsztat_id"] };

function matches(row: Row, column: string, filter: string): boolean {
  const [, negated, operator, raw] = filter.match(/^(not\.)?(\w+)\.(.*)$/s) ?? [];
  const value = row[column] === null || row[column] === undefined ? null : String(row[column]);
  const result = operator === "eq" ? value === raw
    : operator === "neq" ? value !== raw
    : operator === "in" ? raw.slice(1, -1).split(",").map((v) => v.replace(/^"|"$/g, "")).includes(value ?? "")
    : operator === "is" ? value === (raw === "null" ? null : raw)
    : operator === "gte" ? value !== null && value >= raw
    : operator === "lte" ? value !== null && value <= raw
    : undefined;
  if (result === undefined) throw new Error(`Unsupported filter ${column}=${filter}`);
  return negated ? !result : result;
}

export function demoRest(request: Request, viewer: Viewer | null): Response {
  const refuse = (status: number, message: string) => Response.json({ message, code: "demo", details: null, hint: null }, { status });
  if (request.method !== "GET" && request.method !== "HEAD") return refuse(403, "Dane testowe są tylko do odczytu.");
  if (!viewer) return refuse(401, "Wybierz osobę testową.");
  const url = new URL(request.url);
  const all = tables(viewer);
  const name = url.pathname.slice("/rest/v1/".length);
  let rows = Object.hasOwn(all, name) ? all[name] : []; // tables without test data look empty

  for (const [column, filter] of url.searchParams) {
    if (!["select", "order", "limit", "offset", "columns"].includes(column)) rows = rows.filter((r) => matches(r, column, filter));
  }
  const order = (url.searchParams.get("order") ?? "").split(",").filter(Boolean).map((o) => o.split("."));
  rows = [...rows].sort((a, b) => {
    for (const [column, direction] of order) {
      const [x, y] = [a[column], b[column]];
      if (x === y) continue;
      if (x === null || x === undefined) return 1;
      if (y === null || y === undefined) return -1;
      const compared = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "pl");
      if (compared) return direction === "desc" ? -compared : compared;
    }
    return 0;
  });
  const total = rows.length;
  if (url.searchParams.has("limit")) rows = rows.slice(0, Number(url.searchParams.get("limit")));

  const embeds = [...(url.searchParams.get("select") ?? "").matchAll(/(\w+)\(/g)].map((m) => m[1]);
  if (embeds.length) {
    // Names of people in the same studio are visible in the panel even to other members; the rest is for the owner.
    const lookup: Record<string, Row[]> = { ...all, profile: viewer.role === "owner" ? all.profile : all.profile_public };
    rows = rows.map((r) => ({ ...r, ...Object.fromEntries(embeds.map((table) => {
      const key = FOREIGN_KEYS[table]?.find((column) => column in r);
      const found = key ? lookup[table]?.find((x) => x.id === r[key]) : undefined;
      return [table, found ?? null];
    })) }));
  }

  const headers = { "content-range": `${rows.length ? `0-${rows.length - 1}` : "*"}/${request.headers.get("prefer")?.includes("count=") ? total : "*"}` };
  if (request.method === "HEAD") return new Response(null, { headers });
  if (request.headers.get("accept")?.includes("vnd.pgrst.object")) return rows.length === 1 ? Response.json(rows[0], { headers }) : refuse(406, "Brak rekordu.");
  return Response.json(rows, { headers });
}

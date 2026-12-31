import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test as base, type BrowserContext, type Page, type Route } from "@playwright/test";
import type { BuddySession, ChatEvent, ChatRequest, ChatResponse, Conversation } from "../../src/lib/buddy-api";

/** Set in playwright.config.ts. Nothing listens here, so a request without a mock cannot reach a real backend. */
export const API = "http://127.0.0.1:9";

type Row = Record<string, unknown>;
const profile = (id: string, imie: string, rola: string, pracownia_id = "dwa-wypaly") => ({ id, imie, rola, pracownia_id, abonament: rola === "czlonek" ? "Open" : "", email: `${id}@example.com`, uprawnienia: {}, avatar_url: null });
const work = (id: number, czlonek_id: string, tytul: string) => ({ id, czlonek_id, tytul, co: "kubek", metoda: "lepienie", status: "1 wypał in progress", utworzono: "2026-04-01", glina_kg: 1, wlasna_glina: false, notatka: "", tagi: [], zadania: [], foto_url: null });

function panelTables(): Record<string, Row[]> {
  return {
    profile: [profile("anna", "Anna Testowa", "czlonek"), profile("bartek", "Bartek Testowy", "czlonek"), profile("owner-1", "Właściciel testowy", "wlasciciel"), profile("owner-2", "Drugi właściciel", "wlasciciel", "przykladowa")],
    prace: [work(1, "anna", "Kubek w paski"), work(2, "bartek", "Talerz obiadowy")],
    wypaly: [{ id: 11, praca_id: 1, czlonek_id: "anna", etap: 1, kg: 0.5, status: "do odbioru", data: "2026-04-02", termin: "2026-04-16", asap: false, zlecony: false, cienka: false, tylko1: false, szkliwa: [], wlasne_szkliwa: false, dostawa: "odbiór", odbiorca: "", zuzycie_szkliwa: null, zgubiony: false }],
    cennik: [{ id: 1, glina_kg: 12, biskwit_kg: 15, szkliwny_kg: 20, asap_procent: 50, limit_polki_dni: 30, szkliwo_g_kg: 0 }],
    tresci: [{ id: 1, typ: "faq", tytul: "Godziny otwarcia", opis: "Pracownia jest czynna 10-20.", body: "" }],
  };
}

export const reply = (route: Route, json: unknown, status = 200) => route.fulfill({ status, json, headers: { "access-control-allow-origin": "*", "access-control-expose-headers": "content-range" } });
export const tokenOf = (route: Route) => route.request().headers().authorization?.replace("Bearer ", "") ?? null;

/** The part of the read-only panel data that these tests look at. */
async function mockPanel(context: BrowserContext) {
  const tables = panelTables();
  await context.route(`${API}/rest/v1/**`, (route) => {
    const request = route.request();
    if (request.method() !== "GET" && request.method() !== "HEAD") return reply(route, { message: "Dane testowe są tylko do odczytu." }, 403);
    const url = new URL(request.url());
    let rows = tables[url.pathname.split("/").at(-1)!] ?? [];
    for (const [column, filter] of url.searchParams) if (filter.startsWith("eq.")) rows = rows.filter((r) => String(r[column]) === filter.slice(3));
    return reply(route, request.headers().accept?.includes("pgrst.object") ? rows[0] : rows);
  });
}

/** Every test has the panel data, and fails if the page so much as tries to reach the live database. */
export const test = base.extend<{ demoBackend: void }>({
  demoBackend: [async ({ context }, use) => {
    const attempts: string[] = [];
    await context.route(/supabase\.co/, (route) => { attempts.push(route.request().url()); return route.abort(); });
    await context.routeWebSocket(/supabase\.co/, (ws) => { attempts.push(ws.url()); });
    await mockPanel(context);
    await use();
    expect(attempts).toEqual([]);
  }, { auto: true }],
});

export const answer = (text: string, more: Partial<ChatResponse> = {}): ChatResponse => ({ text, sources: [], forwarded: false, ...more });
export const ndjson = (...events: ChatEvent[]) => events.map((e) => `${JSON.stringify(e)}\n`).join("");

type ChatCall = { token: string | null; body: ChatRequest };

/** Mocks the member side, with saved conversations. `onChat` returns the answer, or the text of an error event. */
export async function mockBuddy(page: Page, onChat: (call: ChatCall) => ChatResponse | string = () => answer("ok"), { enabled = true, conversations = [] as Conversation[] } = {}) {
  const calls: ChatCall[] = [];
  const questions: BuddySession["questions"] = [];
  const isAnna = (token: string | null) => token === "demo-anna";
  await page.route(`${API}/api/buddy/session?*`, (route) => {
    const token = tokenOf(route);
    const session: BuddySession = {
      studio: { id: "dwa-wypaly", name: "Dwa Wypały" },
      viewer: token ? { name: isAnna(token) ? "Anna Testowa" : "Bartek Testowy" } : null,
      enabled,
      conversations: isAnna(token) ? conversations.map(({ id, title }) => ({ id, title, updatedAt: "2026-05-04T10:00:00Z" })) : [],
      questions: isAnna(token) ? questions : [],
    };
    return reply(route, session);
  });
  await page.route(`${API}/api/buddy/conversations/*`, (route) => {
    const found = isAnna(tokenOf(route)) && conversations.find((c) => route.request().url().endsWith(`/${c.id}`));
    return found ? reply(route, found) : reply(route, { error: "Nie ma takiej rozmowy." }, 404);
  });
  await page.route(`${API}/api/buddy/chat`, (route) => {
    const call = { token: tokenOf(route), body: route.request().postDataJSON() as ChatRequest };
    calls.push(call);
    const result = onChat(call);
    let conversationId: string | null = null;
    if (typeof result !== "string" && isAnna(call.token)) {
      let conversation = conversations.find((c) => c.id === call.body.conversationId);
      if (!conversation) conversations.unshift(conversation = { id: `r${conversations.length + 1}`, title: call.body.message, messages: [] });
      conversation.messages.push({ role: "user", text: call.body.message }, { role: "assistant", ...result });
      conversationId = conversation.id;
      questions.unshift({ id: `p${questions.length + 1}`, conversationId, text: call.body.message, createdAt: "2026-05-04T10:00:00Z", forwarded: result.forwarded });
    }
    const body = typeof result === "string" ? ndjson({ type: "error", error: result }) : ndjson({ type: "answer", conversationId, ...result });
    return route.fulfill({ body, contentType: "application/x-ndjson", headers: { "access-control-allow-origin": "*" } });
  });
  return calls;
}

/** Sends chat requests to a real server, so that a test decides when each part of an answer arrives. */
export async function streamChat(page: Page) {
  const requests: { response: ServerResponse; closed: Promise<void> }[] = [];
  const server = createServer((request, response) => {
    request.resume();
    response.writeHead(200, { "content-type": "application/x-ndjson", "access-control-allow-origin": "*" });
    response.flushHeaders();
    requests.push({ response, closed: new Promise((resolve) => response.on("close", resolve)) });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  await page.route(`${API}/api/buddy/chat`, (route) => route.continue({ url: `http://127.0.0.1:${port}/` }));
  page.on("close", () => { server.close(); server.closeAllConnections(); });
  return {
    /** The n-th chat request, once it has arrived. */
    async request(n: number) {
      await expect.poll(() => requests.length).toBeGreaterThan(n);
      const { response, closed } = requests[n];
      return { closed, write: (part: string | Uint8Array) => { response.write(part); }, send: (event: ChatEvent) => { response.write(ndjson(event)); }, end: () => { response.end(); } };
    },
  };
}

export const input = (page: Page) => page.getByRole("textbox", { name: "Pytanie do Buddy'ego" });
export const chat = (page: Page) => page.getByRole("log");
export async function askBuddy(page: Page, question: string) {
  await input(page).fill(question);
  await input(page).press("Enter");
}
export async function choosePerson(page: Page, person: string) {
  await page.getByRole("combobox", { name: "Jesteś jako" }).click();
  await page.getByRole("option", { name: person, exact: true }).click();
}

export async function expectNoHorizontalScroll(page: Page) {
  for (const width of [320, 375, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `overflow at ${width}px`).toBeLessThanOrEqual(0);
  }
}

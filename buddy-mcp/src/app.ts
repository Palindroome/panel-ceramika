import { z } from "zod";
import type { BuddySession, ChatResponse, StudioBuddy } from "../../src/lib/buddy-api.ts";
import { DEMO_TOKENS } from "../fixtures/panel.ts";
import { answer, LlmError } from "./agent.ts";
import { SITES } from "./config.ts";
import { handleMcp } from "./mcp.ts";
import { docText, importSite, readStudio, updateStudio } from "./store.ts";
import { TOOLS } from "./tools.ts";
import type { Viewer } from "./types.ts";

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const Turn = z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(4000) });
const Chat = z.object({ message: z.string().trim().min(1).max(1000), history: z.array(Turn).max(6).default([]), studio: z.string().optional() });
const DocsStatus = z.object({ ids: z.array(z.string()).min(1).max(500), status: z.enum(["draft", "approved", "hidden"]) });
const DocText = z.object({ text: z.string().trim().min(1).max(100_000).nullable() });
const SettingsBody = z.object({ enabled: z.boolean(), tools: z.record(z.string(), z.boolean()) });

/** A wrong token is an error, never a silent downgrade to guest. */
function identify(request: Request): Viewer | null {
  const header = request.headers.get("authorization");
  if (header === null) return null;
  const token = header.match(/^Bearer (\S+)$/i)?.[1];
  if (!token || !Object.hasOwn(DEMO_TOKENS, token)) throw new HttpError(401, "Nieprawidłowe logowanie.");
  return DEMO_TOKENS[token];
}

/** Signed-in people always get their own studio; only guests name one. */
function studioFor(viewer: Viewer | null, requested: string | null | undefined): string {
  if (viewer && requested && requested !== viewer.studioId) throw new HttpError(403, "To konto należy do innej pracowni.");
  const id = viewer?.studioId ?? requested ?? "";
  if (!Object.hasOwn(SITES, id)) throw new HttpError(404, "Nie ma takiej pracowni.");
  return id;
}

async function body<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(await request.json().catch(() => undefined));
  if (!parsed.success) throw new HttpError(400, "Nieprawidłowe dane.");
  return parsed.data;
}

function studioView(studioId: string): StudioBuddy {
  const { name, website } = SITES[studioId];
  const state = readStudio(studioId);
  const names = new Map(Object.values(DEMO_TOKENS).map((v) => [v.id, v.name]));
  return {
    studio: { id: studioId, name, website },
    fetchedAt: state.fetchedAt,
    importedAt: state.importedAt,
    enabled: state.settings.enabled,
    tools: TOOLS.map((t) => ({ name: t.name, label: t.label, description: t.summary, membersOnly: t.membersOnly, enabled: !state.settings.disabledTools.includes(t.name) })),
    docs: state.docs.map((d) => ({ id: d.id, type: d.type, title: d.title, url: d.url, modified: d.modified, text: docText(d), edited: d.editedText !== null, status: d.status })),
    questions: state.questions.map((q) => ({ id: q.id, author: names.get(q.authorId) ?? "członek", text: q.text, createdAt: q.createdAt })),
  };
}

async function chat(request: Request, viewer: Viewer | null): Promise<ChatResponse> {
  if (viewer?.role === "owner") throw new HttpError(403, "Podgląd działa jako gość, bez logowania.");
  const { message, history, studio } = await body(request, Chat);
  const studioId = studioFor(viewer, studio);
  if (!readStudio(studioId).settings.enabled) throw new HttpError(403, "Buddy jest wyłączony przez pracownię.");
  const result = await answer({ studioId, viewer }, history, message);
  const forwarded = result.unanswered && viewer !== null;
  if (forwarded) {
    updateStudio(studioId, ({ questions }) => {
      if (!questions.some((q) => q.authorId === viewer.id && q.text === message)) questions.push({ id: (questions.at(-1)?.id ?? 0) + 1, authorId: viewer.id, text: message, createdAt: new Date().toISOString() });
    });
  }
  return { text: result.text, sources: result.sources, forwarded };
}

function session(viewer: Viewer | null, studioId: string): BuddySession {
  const state = readStudio(studioId);
  return {
    studio: { id: studioId, name: SITES[studioId].name },
    viewer: viewer && { name: viewer.name },
    enabled: state.settings.enabled,
    questions: viewer ? state.questions.filter((q) => q.authorId === viewer.id).map(({ id, text, createdAt }) => ({ id, text, createdAt })).reverse() : [],
  };
}

async function studioApi(request: Request, viewer: Viewer | null, path: string): Promise<StudioBuddy> {
  if (viewer?.role !== "owner") throw new HttpError(viewer ? 403 : 401, "Tylko dla właściciela pracowni.");
  const id = viewer.studioId;
  const route = `${request.method} ${path}`;
  const docId = path.match(/^\/api\/studio\/docs\/([^/]+)$/)?.[1];
  if (route === "POST /api/studio/import") {
    try {
      importSite(id);
    } catch (error) {
      console.error(error);
      throw new HttpError(409, "Nie udało się wczytać kopii strony. Sprawdź, czy została pobrana.");
    }
  } else if (route === "PATCH /api/studio/docs") {
    const { ids, status } = await body(request, DocsStatus);
    updateStudio(id, ({ docs }) => {
      for (const doc of docs) if (ids.includes(doc.id)) doc.status = status;
    });
  } else if (request.method === "PATCH" && docId) {
    const { text } = await body(request, DocText);
    updateStudio(id, ({ docs }) => {
      const doc = docs.find((d) => d.id === decodeURIComponent(docId));
      if (!doc) throw new HttpError(404, "Nie ma takiej strony.");
      doc.editedText = text === doc.sourceText ? null : text;
    });
  } else if (route === "PUT /api/studio/settings") {
    const { enabled, tools } = await body(request, SettingsBody);
    updateStudio(id, (state) => {
      state.settings = { enabled, disabledTools: TOOLS.map((t) => t.name).filter((name) => tools[name] === false) };
    });
  } else if (route !== "GET /api/studio") {
    throw new HttpError(404, "Nie ma takiego adresu.");
  }
  return studioView(id);
}

async function route(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const viewer = identify(request);
  const mcpStudio = url.pathname.match(/^\/mcp\/([\w-]+)$/)?.[1];
  if (mcpStudio) return handleMcp(request, { studioId: studioFor(viewer, mcpStudio), viewer });
  if (request.method === "GET" && url.pathname === "/api/buddy/session") return Response.json(session(viewer, studioFor(viewer, url.searchParams.get("studio"))));
  if (request.method === "POST" && url.pathname === "/api/buddy/chat") return Response.json(await chat(request, viewer));
  if (url.pathname === "/api/studio" || url.pathname.startsWith("/api/studio/")) return Response.json(await studioApi(request, viewer, url.pathname));
  throw new HttpError(404, "Nie ma takiego adresu.");
}

function cors(request: Request): Record<string, string> {
  const origin = request.headers.get("origin");
  if (!origin || !["localhost", "127.0.0.1"].includes(new URL(origin).hostname)) return {};
  return { "access-control-allow-origin": origin, "access-control-allow-headers": "authorization, content-type, mcp-protocol-version, mcp-session-id", "access-control-allow-methods": "GET, POST, PATCH, PUT", vary: "Origin" };
}

export async function app(request: Request): Promise<Response> {
  let response: Response;
  try {
    response = request.method === "OPTIONS" ? new Response(null, { status: 204 }) : await route(request);
  } catch (error) {
    const known = error instanceof HttpError;
    if (!known) console.error(error);
    const status = known ? error.status : error instanceof LlmError ? 503 : 500;
    const message = known ? error.message : error instanceof LlmError ? "Buddy chwilowo nie działa. Spróbuj ponownie za chwilę." : "Coś poszło nie tak.";
    response = Response.json({ error: message }, { status });
  }
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(cors(request))) headers.set(name, value);
  return new Response(response.body, { status: response.status, headers });
}

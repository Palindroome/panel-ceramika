import type { BuddySession, ChatEvent, ChatRequest, Conversation, DocStatus, DocTextRequest, SettingsRequest, StudioBuddy } from "@/lib/buddy-api";

export const BASE = process.env.NEXT_PUBLIC_BUDDY_URL ?? "http://127.0.0.1:8787";

const NO_CONNECTION = "Nie można połączyć się z serwerem Buddy'ego. Sprawdź, czy jest uruchomiony.";
const BROKEN = "Serwer Buddy'ego zwrócił błąd. Spróbuj ponownie.";

type Options = { method?: string; body?: unknown; signal?: AbortSignal };

/** Resolves only for a successful status. Every rejection is an Error with a message ready to show to the user. */
async function call(token: string | null, path: string, { method = "GET", body, signal }: Options): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(BASE + path, {
      method,
      signal,
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error(NO_CONNECTION);
  }
  if (response.ok) return response;
  const data = await response.json().catch(() => null);
  throw new Error(data?.error ?? BROKEN);
}

async function request<T>(token: string | null, path: string, method?: string, body?: unknown): Promise<T> {
  const response = await call(token, path, { method, body });
  return response.json().catch(() => { throw new Error(BROKEN); });
}

/** Yields one event per line of an NDJSON body, however the network cuts it. */
async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let rest = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      const lines = (rest + decoder.decode(value, { stream: !done })).split("\n");
      rest = done ? "" : lines.pop()!;
      for (const line of lines) if (line.trim()) yield JSON.parse(line);
      if (done) return;
    }
  } finally {
    // Also reached when the caller has its answer and stops reading.
    reader.cancel().catch(() => {});
  }
}

type Answer = Extract<ChatEvent, { type: "answer" }>;
type Progress = Exclude<ChatEvent, { type: "answer" | "error" }>;

/** Reports progress until the answer arrives. */
export async function sendChat(token: string | null, body: ChatRequest, { signal, onProgress }: { signal: AbortSignal; onProgress: (event: Progress) => void }): Promise<Answer> {
  const response = await call(token, "/api/buddy/chat", { method: "POST", body, signal });
  let failure = BROKEN;
  try {
    if (response.body) {
      for await (const event of readEvents(response.body)) {
        if (event.type === "answer") return event;
        if (event.type === "error") {
          failure = event.error;
          break;
        }
        onProgress(event);
      }
    }
  } catch {
    // The connection broke or a line was not JSON: the same to the user as a stream without an answer.
  }
  throw new Error(failure);
}

export const getSession = (token: string | null, studio: string) =>
  request<BuddySession>(token, `/api/buddy/session?studio=${encodeURIComponent(studio)}`);

export const getConversation = (token: string, id: string) =>
  request<Conversation>(token, `/api/buddy/conversations/${encodeURIComponent(id)}`);

export const getStudio = (token: string) => request<StudioBuddy>(token, "/api/studio");

export const importStudio = (token: string) => request<StudioBuddy>(token, "/api/studio/import", "POST");

export const setDocsStatus = (token: string, ids: string[], status: DocStatus) =>
  request<StudioBuddy>(token, "/api/studio/docs", "PATCH", { ids, status });

export const setDocText = (token: string, id: string, text: DocTextRequest["text"]) =>
  request<StudioBuddy>(token, `/api/studio/docs/${encodeURIComponent(id)}`, "PATCH", { text });

export const saveSettings = (token: string, body: SettingsRequest) =>
  request<StudioBuddy>(token, "/api/studio/settings", "PUT", body);

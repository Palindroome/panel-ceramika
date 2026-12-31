import type { BuddySession, ChatRequest, ChatResponse, DocStatus, DocTextRequest, SettingsRequest, StudioBuddy } from "@/lib/buddy-api";

const BASE = process.env.NEXT_PUBLIC_BUDDY_URL ?? "http://127.0.0.1:8787";

/** Rejects with an Error whose message is ready to show to the user. */
async function request<T>(token: string | null, path: string, method = "GET", body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(BASE + path, {
      method,
      headers: {
        ...(token && { Authorization: `Bearer ${token}` }),
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Nie można połączyć się z serwerem Buddy'ego. Sprawdź, czy jest uruchomiony.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) throw new Error(data?.error ?? "Serwer Buddy'ego zwrócił błąd. Spróbuj ponownie.");
  return data as T;
}

export const getSession = (token: string | null, studio: string) =>
  request<BuddySession>(token, `/api/buddy/session?studio=${encodeURIComponent(studio)}`);

export const sendChat = (token: string | null, body: ChatRequest) =>
  request<ChatResponse>(token, "/api/buddy/chat", "POST", body);

export const getStudio = (token: string) => request<StudioBuddy>(token, "/api/studio");

export const importStudio = (token: string) => request<StudioBuddy>(token, "/api/studio/import", "POST");

export const setDocsStatus = (token: string, ids: string[], status: DocStatus) =>
  request<StudioBuddy>(token, "/api/studio/docs", "PATCH", { ids, status });

export const setDocText = (token: string, id: string, text: DocTextRequest["text"]) =>
  request<StudioBuddy>(token, `/api/studio/docs/${encodeURIComponent(id)}`, "PATCH", { text });

export const saveSettings = (token: string, body: SettingsRequest) =>
  request<StudioBuddy>(token, "/api/studio/settings", "PUT", body);

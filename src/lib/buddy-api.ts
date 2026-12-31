/**
 * Contract between the Buddy screens and the local Buddy backend (buddy-mcp/).
 * JSON over HTTP; errors are { error: string } in Polish with a 4xx/5xx status.
 * Identity comes only from "Authorization: Bearer <token>". Without it the caller is a guest.
 */

export type BuddySource = {
  title: string;
  /** Absolute for the studio's website, or a panel path such as "/czlonek" (use next/link). */
  url: string;
};

export type ChatTurn = { role: "user" | "assistant"; text: string };

/** GET /api/buddy/session?studio=<id> (the studio parameter is for guests; members get their own studio) */
export type BuddySession = {
  studio: { id: string; name: string };
  /** null for a guest, whose conversations are not saved */
  viewer: { name: string } | null;
  enabled: boolean;
  /** Newest first. Only the member sees them; the studio sees forwarded questions only. */
  conversations: { id: string; title: string; updatedAt: string }[];
  /** Everything the member has asked, newest first. */
  questions: { id: string; conversationId: string; text: string; createdAt: string; forwarded: boolean }[];
};

/**
 * POST /api/buddy/chat. Members send the conversation to continue, or null to start a new one; the backend
 * knows its history. Guests send the history themselves (at most 12 turns of 4000 characters).
 */
export type ChatRequest = { message: string; conversationId?: string | null; history?: ChatTurn[]; studio?: string };
export type ChatResponse = {
  text: string;
  sources: BuddySource[];
  /** The answer was not found and a member's question was saved for the studio. */
  forwarded: boolean;
};

/**
 * What Buddy is doing, in order. Sent as application/x-ndjson: one JSON object per line.
 * Problems found before the work starts are a normal { error } response with a 4xx status instead.
 */
export type ChatEvent =
  /** The next piece of the model's reasoning. Append it to the current thinking step. */
  | { type: "thinking"; text: string }
  /** A tool starts, e.g. label "Prace członka", detail "wypał 2 kg". Later thinking belongs to a new step. */
  | { type: "tool"; id: string; label: string; detail: string | null }
  | { type: "tool_done"; id: string; ok: boolean }
  /** The last event of a successful answer. conversationId is null for a guest. */
  | ({ type: "answer"; conversationId: string | null } & ChatResponse)
  /** The last event of a failed one. Nothing was saved. */
  | { type: "error"; error: string };

/** GET /api/buddy/conversations/<id> */
export type Conversation = { id: string; title: string; messages: (ChatTurn & Partial<ChatResponse>)[] };

export type DocStatus = "draft" | "approved" | "hidden";
export type StudioDoc = {
  id: string;
  type: "page" | "blog" | "offer";
  title: string;
  url: string;
  modified: string | null;
  /** The text Buddy uses: the owner's version when edited, otherwise the imported one. */
  text: string;
  edited: boolean;
  status: DocStatus;
};
export type StudioTool = { name: string; label: string; description: string; membersOnly: boolean; enabled: boolean };

/** GET /api/studio (owner token). Every studio write below returns the new state. */
export type StudioBuddy = {
  studio: { id: string; name: string; website: string };
  /** When the copy of the website was downloaded, and when it was last imported here. */
  fetchedAt: string | null;
  importedAt: string | null;
  enabled: boolean;
  tools: StudioTool[];
  docs: StudioDoc[];
  questions: { id: number; author: string; text: string; createdAt: string }[];
};

/** PATCH /api/studio/docs { ids, status }: approve, hide or return several pages to draft at once. */
export type DocsStatusRequest = { ids: string[]; status: DocStatus };
/** PATCH /api/studio/docs/<id> { text }: null restores the imported text. */
export type DocTextRequest = { text: string | null };
/** PUT /api/studio/settings */
export type SettingsRequest = { enabled: boolean; tools: Record<string, boolean> };
/* POST /api/studio/import has no body: new or changed pages arrive as drafts. */

/*
 * Demo mode also answers GET /rest/v1/<table> like Supabase does, read-only and with the same made-up data
 * Buddy uses, so the real panel screens can be opened next to the chat. The access token is a demo token.
 */

/** Made-up people for the local test screens. The backend accepts these tokens only in demo mode. */
export const DEMO_VIEWERS = [
  { token: "demo-anna", id: "anna", label: "Anna, Dwa Wypały", studio: "dwa-wypaly" },
  { token: "demo-bartek", id: "bartek", label: "Bartek, Dwa Wypały", studio: "dwa-wypaly" },
  { token: "demo-celina", id: "celina", label: "Celina, Pracownia Przykładowa", studio: "przykladowa" },
  { token: null, id: null, label: "Gość, Dwa Wypały", studio: "dwa-wypaly" },
] as const;
export const DEMO_OWNERS = [
  { token: "demo-owner-dwa-wypaly", id: "owner-1", label: "Dwa Wypały" },
  { token: "demo-owner-przykladowa", id: "owner-2", label: "Pracownia Przykładowa" },
] as const;

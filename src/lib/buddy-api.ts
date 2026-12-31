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
  /** null for a guest */
  viewer: { name: string } | null;
  enabled: boolean;
  questions: { id: number; text: string; createdAt: string }[];
};

/** POST /api/buddy/chat */
export type ChatRequest = { message: string; history: ChatTurn[]; studio?: string };
export type ChatResponse = {
  text: string;
  sources: BuddySource[];
  /** The answer was not found and a member's question was saved for the studio. */
  forwarded: boolean;
};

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

/** Made-up people for the local test screens. The backend accepts these tokens only in demo mode. */
export const DEMO_VIEWERS = [
  { token: "demo-anna", label: "Anna, Dwa Wypały", studio: "dwa-wypaly" },
  { token: "demo-bartek", label: "Bartek, Dwa Wypały", studio: "dwa-wypaly" },
  { token: "demo-celina", label: "Celina, Pracownia Przykładowa", studio: "przykladowa" },
  { token: null, label: "Gość, Dwa Wypały", studio: "dwa-wypaly" },
] as const;
export const DEMO_OWNERS = [
  { token: "demo-owner-dwa-wypaly", label: "Dwa Wypały" },
  { token: "demo-owner-przykladowa", label: "Pracownia Przykładowa" },
] as const;

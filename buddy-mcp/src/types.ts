import type { ChatResponse, ChatTurn, DocStatus } from "@/lib/buddy-api";

/** One imported page. Buddy only ever sees approved ones. */
export type Doc = {
  id: string;
  type: "page" | "blog" | "offer";
  title: string;
  url: string;
  modified: string | null;
  sourceText: string;
  /** The owner's version; replaces sourceText when set. */
  editedText: string | null;
  status: DocStatus;
};

/** Price and availability of a workshop or voucher. Shares its id with the Doc that describes it. */
export type Offer = {
  id: string;
  title: string;
  url: string;
  kind: "weekly" | "one-off" | "voucher";
  priceFrom: number | null;
  /** null: the shop doesn't track free places for it. */
  places: number | null;
  variants: { name: string; price: number | null; places: number | null }[];
  unavailableVariants: string[];
  dates: string[];
};

export type Settings = { enabled: boolean; disabledTools: string[] };
export type Question = { id: number; authorId: string; text: string; createdAt: string };

export type SavedMessage = ChatTurn & Partial<ChatResponse> & { at: string };
/** Private to the member. The studio never gets these. */
export type SavedConversation = { id: string; memberId: string; messages: SavedMessage[] };

export type StudioState = {
  fetchedAt: string | null;
  importedAt: string | null;
  docs: Doc[];
  offers: Offer[];
  settings: Settings;
  questions: Question[];
  conversations: SavedConversation[];
};

export type Studio = { id: string; name: string; website: string; contact: string };

/** Who is asking. Always derived from the token, never from model or request input. */
export type Viewer = { id: string; name: string; studioId: string; role: "member" | "owner" };

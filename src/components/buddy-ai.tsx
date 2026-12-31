"use client";

import { useEffect, useRef, useState } from "react";
import { PowerOff, Unplug } from "lucide-react";
import { BuddyChat, BuddyScreen, type AnsweredTurn, type AskBuddy } from "@/components/buddy-chat";
import { PustyStan } from "@/components/pusty-stan";
import { StatusBadge } from "@/components/status-badge";
import { SkeletonTabeli } from "@/components/wczytywanie";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import type { BuddySession, Conversation } from "@/lib/buddy-api";
import { getConversation, getSession, sendChat } from "@/lib/buddy-client";

/** The conversation on screen. A new key means a new chat, which also aborts an answer in flight. */
type Open = { key: number; id: string | null; turns: AnsweredTurn[]; loading?: boolean; autoFocus?: boolean };

function toTurns({ messages }: Conversation): AnsweredTurn[] {
  return messages.flatMap((m, i) => {
    const question = messages[i - 1];
    return m.role === "assistant" && question?.role === "user"
      ? [{ question: question.text, answer: { text: m.text, sources: m.sources ?? [], forwarded: m.forwarded ?? false } }]
      : [];
  });
}

// The storage may be unavailable; then the open conversation is just not remembered.
function remember(key: string, id: string | null) {
  try {
    if (id) sessionStorage.setItem(key, id);
    else sessionStorage.removeItem(key);
  } catch {}
}
function recall(key: string) {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

const formatTime = (iso: string) => new Date(iso).toLocaleString("pl-PL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const listClass = "max-h-96 divide-y overflow-y-auto";

function ListItem({ title, active, onClick, children }: { title: string; active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <li>
      <button
        type="button"
        aria-current={active || undefined}
        className={cn("w-full space-y-1 rounded-lg px-2 py-2.5 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset", active && "bg-muted")}
        onClick={onClick}
      >
        <span className="line-clamp-2 font-medium wrap-anywhere">{title}</span>
        <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">{children}</span>
      </button>
    </li>
  );
}

function History({ session, openId, error, onOpen }: { session: BuddySession; openId: string | null; error: string; onOpen: (id: string) => void }) {
  const { questions, conversations } = session;
  return (
    <Card className="h-fit min-w-0">
      <CardContent>
        <Tabs defaultValue="questions">
          <TabsList className="mb-2 max-w-full">
            <TabsTrigger value="questions" className="px-2.5">Moje pytania ({questions.length})</TabsTrigger>
            <TabsTrigger value="conversations" className="px-2.5">Rozmowy ({conversations.length})</TabsTrigger>
          </TabsList>
          {error && <p role="alert" className="mb-2 font-medium text-destructive">{error}</p>}
          <TabsContent value="questions">
            {questions.length === 0 && <p className="text-muted-foreground">Tu pojawią się wszystkie Twoje pytania.</p>}
            <ul className={listClass}>
              {questions.map((q) => (
                <ListItem key={q.id} title={q.text} active={false} onClick={() => onOpen(q.conversationId)}>
                  <StatusBadge value={q.forwarded ? "do zapłaty" : "opłacone"}>{q.forwarded ? "przekazano pracowni" : "odpowiedział Buddy"}</StatusBadge>
                  {formatTime(q.createdAt)}
                </ListItem>
              ))}
            </ul>
          </TabsContent>
          <TabsContent value="conversations">
            {conversations.length === 0 && <p className="text-muted-foreground">Tu pojawią się Twoje rozmowy z Buddym.</p>}
            <ul className={listClass}>
              {conversations.map((c) => <ListItem key={c.id} title={c.title} active={c.id === openId} onClick={() => onOpen(c.id)}>{formatTime(c.updatedAt)}</ListItem>)}
            </ul>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}

/** Buddy with a language model, for a member (token) or a guest of the given studio (null). */
export function BuddyAi({ token, studio, storageKey }: {
  token: string | null;
  studio: string;
  /** Where to remember the open conversation; different for every person. */
  storageKey: string;
}) {
  const [session, setSession] = useState<BuddySession | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState<Open>({ key: 0, id: null, turns: [] });
  const [openError, setOpenError] = useState("");
  const nextKey = useRef(1);
  const chat = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let current = true;
    const id = token && recall(storageKey);
    // A conversation that cannot be restored just means starting a new one.
    const conversation = token && id ? getConversation(token, id).catch(() => null) : null;
    Promise.all([getSession(token, studio), conversation]).then(
      ([s, c]) => {
        if (!current) return;
        setSession(s);
        if (c) setOpen({ key: nextKey.current++, id: c.id, turns: toTurns(c) });
      },
      (e: Error) => { if (current) setError(e.message); },
    );
    return () => { current = false; };
  }, [token, studio, storageKey, attempt]);

  function startNew() {
    remember(storageKey, null);
    setOpenError("");
    setOpen({ key: nextKey.current++, id: null, turns: [], autoFocus: true });
  }

  async function openConversation(id: string) {
    if (!token) return;
    const key = nextKey.current++;
    setOpenError("");
    setOpen({ key, id, turns: [], loading: true });
    chat.current?.scrollIntoView({ block: "nearest" });
    let next: Open = { key, id: null, turns: [] };
    try {
      next = { key, id, turns: toTurns(await getConversation(token, id)) };
    } catch (e) {
      setOpenError(e instanceof Error ? e.message : "Nie udało się otworzyć rozmowy.");
    }
    // Something else may have been opened in the meantime.
    if (nextKey.current !== key + 1) return;
    remember(storageKey, next.id);
    setOpen(next);
  }

  const ask: AskBuddy = async (message, { history, signal, onProgress }) => {
    const answer = await sendChat(token, token ? { message, conversationId: open.id } : { message, history, studio }, { signal, onProgress });
    // Too late: the chat was stopped or replaced while the last part was on its way.
    signal.throwIfAborted();
    if (token) {
      remember(storageKey, answer.conversationId);
      setOpen((o) => ({ ...o, id: answer.conversationId }));
      // A failed refresh only leaves the lists a little old; the answer itself is fine.
      getSession(token, studio).then(setSession, () => {});
    }
    return answer;
  };

  if (error) {
    return (
      <BuddyScreen>
        <Card>
          <PustyStan
            ikona={Unplug}
            tytul="Buddy jest niedostępny"
            opis={error}
            akcja={<Button size="sm" variant="outline" onClick={() => { setError(""); setAttempt((n) => n + 1); }}>Spróbuj ponownie</Button>}
          />
        </Card>
      </BuddyScreen>
    );
  }
  if (!session) return <BuddyScreen><Card className="px-5"><SkeletonTabeli /></Card></BuddyScreen>;
  if (!session.enabled) {
    return <BuddyScreen><Card><PustyStan ikona={PowerOff} tytul="Buddy jest wyłączony" opis="Pracownia wyłączyła Buddy'ego. Z pytaniami zwróć się do niej bezpośrednio." /></Card></BuddyScreen>;
  }

  const side = token ? <History session={session} openId={open.id} error={openError} onOpen={openConversation} /> : (
    <Card className="h-fit">
      <CardHeader><CardTitle className="text-base">Moje pytania</CardTitle></CardHeader>
      <CardContent><p className="text-sm text-muted-foreground">Pytania i rozmowy gości nie są zapisywane.</p></CardContent>
    </Card>
  );

  return (
    <BuddyScreen side={side}>
      <div ref={chat} className="scroll-mt-4">
        {open.loading ? <Card className="h-[calc(100vh-14rem)] px-5"><SkeletonTabeli /></Card> : (
          <BuddyChat key={open.key} ai name={session.viewer?.name.split(" ")[0] ?? null} ask={ask} earlier={open.turns} onNew={startNew} autoFocus={open.autoFocus} />
        )}
      </div>
    </BuddyScreen>
  );
}

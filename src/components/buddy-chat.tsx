"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCw, Send, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/app-shell";
import { BezpiecznyLink } from "@/components/bezpieczny-link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/status-badge";
import { cn } from "@/lib/utils";
import type { ChatTurn } from "@/lib/buddy-api";

export type BuddyAnswer = { text: string; sources: { title: string; url?: string }[]; forwarded: boolean };
/** Rejects with an Error whose message can be shown to the user. */
export type AskBuddy = (message: string, history: ChatTurn[]) => Promise<BuddyAnswer>;
export type BuddyQuestion = { id: number; text: string; status: string; answer?: string | null };

type ChatProps = {
  /** First name for the greeting; null for a guest, whose questions are not saved. */
  name: string | null;
  ask: AskBuddy;
  /** Answers come from a language model: they take a while and may be wrong. */
  ai?: boolean;
  className?: string;
};

/** Neither an answer nor an error: still waiting. */
type Turn = { id: number; question: string; answer?: BuddyAnswer; error?: string };

const HISTORY_TURNS = 6;
const MAX_QUESTION = 1000;
const MAX_HISTORY_TEXT = 4000;

const suggestions = ["Jakie są godziny otwarcia?", "Gdzie są szkliwa?", "Ile czeka się na wypał?", "Czy mogę przynieść własną glinę?"];

const bubble = "max-w-[80%] rounded-2xl px-4 py-2.5 text-sm wrap-anywhere";
const buddyBubble = cn(bubble, "self-start bg-secondary");

function Icon() {
  return <Sparkles className="mb-1 size-3.5 opacity-60" />;
}

export function BuddyChat({ name, ask, ai = false, className }: ChatProps) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const nextId = useRef(0);
  const messages = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const askedFromForm = useRef(false);

  const last = turns.at(-1);
  const pending = !!last && !last.answer && !last.error;

  // Slow answers arrive when the reader may be elsewhere in the list: show the start of the newest message.
  useEffect(() => {
    const box = messages.current;
    const newest = box?.lastElementChild;
    if (ai && turns.length > 0 && box && newest instanceof HTMLElement) box.scrollTop = newest.offsetTop - box.offsetTop;
  }, [ai, turns]);

  // Disabling the form while waiting drops keyboard focus; give it back.
  useEffect(() => {
    if (!pending && askedFromForm.current && document.activeElement === document.body) input.current?.focus();
  }, [pending]);

  async function send(question: string, failed?: Turn) {
    const message = question.trim();
    if (!message || pending) return;
    const history = turns
      .flatMap((t): ChatTurn[] => (t.answer ? [{ role: "user", text: t.question }, { role: "assistant", text: t.answer.text.slice(0, MAX_HISTORY_TEXT) }] : []))
      .slice(-HISTORY_TURNS);
    const id = nextId.current++;
    askedFromForm.current = !!form.current?.contains(document.activeElement);
    if (!failed) setText("");
    setTurns((all) => [...all.filter((t) => t !== failed), { id, question: message }]);
    let result: Pick<Turn, "answer" | "error">;
    try {
      result = { answer: await ask(message, history) };
    } catch (e) {
      result = { error: e instanceof Error ? e.message : "Coś poszło nie tak." };
    }
    setTurns((all) => all.map((t) => (t.id === id ? { ...t, ...result } : t)));
  }

  return (
    <Card className={cn("flex h-[calc(100vh-14rem)] flex-col", className)}>
      <CardContent ref={messages} role="log" aria-label="Rozmowa z Buddym" className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
        <div className={buddyBubble}>
          <Icon />
          <p className="whitespace-pre-wrap">
            {`Cześć${name ? ` ${name}` : ""}! Jestem buddy pracowni. Zapytaj mnie, co możesz robić, gdzie co jest albo jak działa wypał. Odpowiadam z treści pracowni.${name ? " Czego nie wiem, przekazuję pracowni." : ""}`}
          </p>
        </div>
        {turns.length === 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {suggestions.map((s) => <Button key={s} size="sm" variant="outline" onClick={() => send(s)}>{s}</Button>)}
          </div>
        )}
        {turns.flatMap((t) => [
          <div key={`${t.id}-q`} className={cn(bubble, "self-end bg-primary text-primary-foreground")}>
            <p className="whitespace-pre-wrap">{t.question}</p>
          </div>,
          <div key={`${t.id}-a`} className={buddyBubble}>
            <Icon />
            {t.answer ? (
              <>
                <p className="whitespace-pre-wrap">{t.answer.text}</p>
                {t.answer.sources.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {t.answer.sources.map((s, i) => (
                      <Badge key={i} variant="outline" className="h-auto min-h-5 max-w-full shrink bg-background py-0 whitespace-normal">
                        <span>Źródło: <BezpiecznyLink href={s.url ?? ""} className="underline underline-offset-2">{s.title}</BezpiecznyLink></span>
                      </Badge>
                    ))}
                  </div>
                )}
                {t.answer.forwarded && <Badge className="mt-2 border-transparent bg-amber-100 text-amber-800 dark:bg-amber-400/10 dark:text-amber-400">Przekazano pracowni</Badge>}
              </>
            ) : t.error ? (
              <div className="space-y-2">
                <p className="text-destructive">{t.error}</p>
                <Button size="sm" variant="outline" disabled={pending} onClick={() => send(t.question, t)}><RotateCw /> Spróbuj ponownie</Button>
              </div>
            ) : (
              <p className="animate-pulse text-muted-foreground motion-reduce:animate-none">Buddy myśli…</p>
            )}
          </div>,
        ])}
      </CardContent>
      <form ref={form} className="flex gap-2 border-t p-3" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <Input ref={input} aria-label="Pytanie do Buddy'ego" placeholder="Zapytaj o pracownię…" maxLength={ai ? MAX_QUESTION : undefined} disabled={pending} value={text} onChange={(e) => setText(e.target.value)} />
        <Button type="submit" size="icon" aria-label="Wyślij" disabled={pending}><Send className="size-4" /></Button>
      </form>
      {ai && <p className="-mt-4 px-3 text-xs text-muted-foreground">Buddy to asystent AI i może się mylić. Ważne informacje potwierdź w pracowni.</p>}
    </Card>
  );
}

/** The whole member screen, shared by /czlonek/buddy and the local test screen. */
export function BuddyScreen({ questions, unavailable, ...chat }: Omit<ChatProps, "className"> & {
  /** null when questions are not saved (a guest). */
  questions: BuddyQuestion[] | null;
  /** Shown instead of the chat. */
  unavailable?: React.ReactNode;
}) {
  return (
    <>
      <PageHeader title="Buddy pracowni" description="Asystent odpowiada z treści Twojej pracowni. Czego nie wie, przekazuje pracowni." />
      {unavailable ? <Card>{unavailable}</Card> : (
        <div className="grid gap-6 lg:grid-cols-3">
          <BuddyChat {...chat} className="lg:col-span-2" />
          <Card className="h-fit">
            <CardHeader><CardTitle className="text-base">Moje pytania do pracowni</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {questions === null && <p className="text-sm text-muted-foreground">Pytania gości nie są zapisywane.</p>}
              {questions?.length === 0 && <p className="text-sm text-muted-foreground">Jeszcze nic nie pytałaś. Pytania bez odpowiedzi w bazie trafiają tutaj.</p>}
              {questions?.map((q) => (
                <div key={q.id} className="space-y-1 border-b pb-3 text-sm last:border-b-0">
                  <div className="flex items-start justify-between gap-2">
                    <span className="min-w-0 font-medium wrap-anywhere">{q.text}</span>
                    <StatusBadge value={q.status === "odpowiedziane" ? "opłacone" : "do zapłaty"}>{q.status}</StatusBadge>
                  </div>
                  {q.answer ? <p className="text-muted-foreground">{q.answer}</p> : <p className="text-xs text-muted-foreground">Czeka na odpowiedź pracowni.</p>}
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </>
  );
}

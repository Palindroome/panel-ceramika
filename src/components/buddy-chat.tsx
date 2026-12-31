"use client";

import { useEffect, useRef, useState } from "react";
import { MessageSquarePlus, RotateCw, Send, Sparkles, Square } from "lucide-react";
import { PageHeader } from "@/components/app-shell";
import { BezpiecznyLink } from "@/components/bezpieczny-link";
import { addProgress, BuddySteps, type ProgressEvent, type Step } from "@/components/buddy-steps";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { ChatTurn } from "@/lib/buddy-api";

export type BuddyAnswer = { text: string; sources: { title: string; url?: string }[]; forwarded: boolean };
export type AskOptions = {
  /** The answered part of this chat, for a backend that does not keep it. */
  history: ChatTurn[];
  /** Aborted by the stop button and when the chat disappears. */
  signal: AbortSignal;
  onProgress: (event: ProgressEvent) => void;
};
/** Rejects with an Error whose message can be shown to the user. */
export type AskBuddy = (message: string, options: AskOptions) => Promise<BuddyAnswer>;
export type AnsweredTurn = { question: string; answer: BuddyAnswer };

type ChatProps = {
  /** First name for the greeting; null for a guest, whose questions are not saved. */
  name: string | null;
  ask: AskBuddy;
  /** Answers come from a language model: they take a while and may be wrong. */
  ai?: boolean;
  /** An earlier conversation to continue. Read once: give the component a new key to show another one. */
  earlier?: AnsweredTurn[];
  /** Shows the "Nowa rozmowa" button. */
  onNew?: () => void;
  autoFocus?: boolean;
  className?: string;
};

/** With neither an answer, an error nor stopped, Buddy is still working on it. */
type Turn = { id: number; question: string; steps: Step[]; answer?: BuddyAnswer; error?: string; stopped?: boolean };

const HISTORY_TURNS = 12;
const MAX_QUESTION = 1000;
const MAX_HISTORY_TEXT = 4000;

const suggestions = ["Jakie są godziny otwarcia?", "Gdzie są szkliwa?", "Ile czeka się na wypał?", "Czy mogę przynieść własną glinę?"];

const bubble = "max-w-[80%] rounded-2xl px-4 py-2.5 text-sm wrap-anywhere";
const buddyBubble = cn(bubble, "self-start bg-secondary");

function Icon() {
  return <Sparkles className="mb-1 size-3.5 opacity-60" />;
}

/** For screen readers: the current step, without the streamed text. */
function statusOf({ steps }: Turn) {
  const last = steps.at(-1);
  return last?.type === "tool" ? `Sprawdzam: ${last.label}` : "Buddy myśli";
}

export function BuddyChat({ name, ask, ai = false, earlier = [], onNew, autoFocus, className }: ChatProps) {
  const [turns, setTurns] = useState<Turn[]>(() => earlier.map((t, id) => ({ ...t, id, steps: [] })));
  const [text, setText] = useState("");
  const nextId = useRef(earlier.length);
  const messages = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const askedFromForm = useRef(false);
  const request = useRef<AbortController>(null);

  const last = turns.at(-1);
  const pending = !!last && !last.answer && !last.error && !last.stopped;

  useEffect(() => () => request.current?.abort(), []);

  // Follow the newest message, starting from its first line, unless the reader has scrolled away.
  useEffect(() => {
    const box = messages.current;
    const newest = box?.lastElementChild;
    if (ai && turns.length > 0 && atBottom.current && box && newest instanceof HTMLElement) box.scrollTop = newest.offsetTop - box.offsetTop;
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
    const controller = new AbortController();
    const update = (change: (turn: Turn) => Turn) => setTurns((all) => all.map((t) => (t.id === id ? change(t) : t)));
    request.current = controller;
    atBottom.current = true;
    askedFromForm.current = !!form.current?.contains(document.activeElement);
    if (!failed) setText("");
    setTurns((all) => [...all.filter((t) => t !== failed), { id, question: message, steps: [] }]);
    let result: Partial<Turn>;
    try {
      const answer = await ask(message, {
        history,
        signal: controller.signal,
        onProgress: (event) => update((t) => ({ ...t, steps: addProgress(t.steps, event) })),
      });
      result = { answer };
    } catch (e) {
      result = controller.signal.aborted ? { stopped: true } : { error: e instanceof Error ? e.message : "Coś poszło nie tak." };
    }
    update((t) => ({ ...t, ...result }));
  }

  return (
    <Card className={cn("flex h-[calc(100vh-14rem)] flex-col", onNew && "gap-0 pt-0", className)}>
      {onNew && (
        <div className="flex items-center justify-between gap-2 border-b py-2 pr-3 pl-5">
          <h2 className="font-medium">Rozmowa</h2>
          <Button size="sm" variant="outline" disabled={turns.length === 0} onClick={onNew}><MessageSquarePlus /> Nowa rozmowa</Button>
        </div>
      )}
      <CardContent
        ref={messages}
        role="log"
        aria-label="Rozmowa z Buddym"
        className="flex flex-1 flex-col gap-3 overflow-y-auto p-4"
        onScroll={({ currentTarget: b }) => { atBottom.current = b.scrollHeight - b.scrollTop - b.clientHeight < 16; }}
      >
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
        {turns.flatMap((t) => {
          const live = !t.answer && !t.error && !t.stopped;
          return [
            <div key={`${t.id}-q`} className={cn(bubble, "self-end bg-primary text-primary-foreground")}>
              <p className="whitespace-pre-wrap">{t.question}</p>
            </div>,
            <div key={`${t.id}-a`} aria-live={live ? "off" : undefined} className={buddyBubble}>
              <Icon />
              <BuddySteps steps={t.steps} live={live} />
              {live && <p className="animate-pulse text-muted-foreground motion-reduce:animate-none">Buddy myśli…</p>}
              {t.answer && (
                <>
                  <p className="whitespace-pre-wrap">{t.answer.text}</p>
                  {t.answer.sources.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {t.answer.sources.map((s, i) => (
                        <Badge key={i} variant="outline" className={cn("bg-background", ai && "h-auto min-h-5 max-w-full shrink py-0 whitespace-normal")}>
                          <span>Źródło: <BezpiecznyLink href={s.url ?? ""} className="underline underline-offset-2">{s.title}</BezpiecznyLink></span>
                        </Badge>
                      ))}
                    </div>
                  )}
                  {t.answer.forwarded && <Badge className="mt-2 border-transparent bg-amber-100 text-amber-800 dark:bg-amber-400/10 dark:text-amber-400">Przekazano pracowni</Badge>}
                </>
              )}
              {(t.error || t.stopped) && (
                <div className="space-y-2">
                  <p className={t.error ? "text-destructive" : "text-muted-foreground"}>{t.error ?? "Zatrzymano odpowiedź."}</p>
                  <Button size="sm" variant="outline" disabled={pending} onClick={() => send(t.question, t)}><RotateCw /> Spróbuj ponownie</Button>
                </div>
              )}
            </div>,
          ];
        })}
      </CardContent>
      {ai && <p role="status" className="sr-only">{pending && last ? statusOf(last) : ""}</p>}
      <form ref={form} className="flex gap-2 border-t p-3" onSubmit={(e) => { e.preventDefault(); send(text); }}>
        <Input ref={input} aria-label="Pytanie do Buddy'ego" placeholder="Zapytaj o pracownię…" maxLength={ai ? MAX_QUESTION : undefined} autoFocus={autoFocus} disabled={pending} value={text} onChange={(e) => setText(e.target.value)} />
        {ai && pending
          ? <Button key="stop" type="button" size="icon" variant="outline" aria-label="Zatrzymaj" onClick={() => request.current?.abort()}><Square className="size-3.5 fill-current" /></Button>
          : <Button key="send" type="submit" size="icon" aria-label="Wyślij" disabled={pending}><Send className="size-4" /></Button>}
      </form>
      {ai && <p className={cn("px-3 text-xs text-muted-foreground", !onNew && "-mt-4")}>Buddy to asystent AI i może się mylić. Ważne informacje potwierdź w pracowni.</p>}
    </Card>
  );
}

/** The member screen, shared by /czlonek/buddy and the version with a language model. On phones the side comes second. */
export function BuddyScreen({ children, side }: { children: React.ReactNode; side?: React.ReactNode }) {
  return (
    <>
      <PageHeader title="Buddy pracowni" description="Asystent odpowiada z treści Twojej pracowni. Czego nie wie, przekazuje pracowni." />
      {side ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="min-w-0 lg:col-span-2">{children}</div>
          {side}
        </div>
      ) : children}
    </>
  );
}

"use client";

import { useEffect, useRef } from "react";
import { Check, LoaderCircle, X } from "lucide-react";
import type { ChatEvent } from "@/lib/buddy-api";

export type ProgressEvent = Extract<ChatEvent, { type: "thinking" | "tool" | "tool_done" }>;
export type Step =
  | { type: "thinking"; text: string }
  | { type: "tool"; id: string; label: string; detail: string | null; state: "running" | "done" | "failed" };

export function addProgress(steps: Step[], event: ProgressEvent): Step[] {
  if (event.type === "tool") return [...steps, { ...event, state: "running" }];
  if (event.type === "tool_done") return steps.map((s) => (s.type === "tool" && s.id === event.id ? { ...s, state: event.ok ? "done" : "failed" } : s));
  const last = steps.at(-1);
  return last?.type === "thinking" ? [...steps.slice(0, -1), { ...last, text: last.text + event.text }] : [...steps, { type: "thinking", text: event.text }];
}

const icons = {
  running: <LoaderCircle className="mt-0.5 size-3.5 shrink-0 animate-spin motion-reduce:animate-none" aria-label="w toku" />,
  done: <Check className="mt-0.5 size-3.5 shrink-0" aria-label="gotowe" />,
  failed: <X className="mt-0.5 size-3.5 shrink-0 text-destructive" aria-label="nie udało się" />,
};

function StepList({ steps, follow }: { steps: Step[]; follow: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);

  useEffect(() => {
    if (follow && box.current && atBottom.current) box.current.scrollTop = box.current.scrollHeight;
  }, [follow, steps]);

  return (
    <div
      ref={box}
      role="group"
      aria-label="Kroki Buddy'ego"
      tabIndex={0}
      className="max-h-40 space-y-2 overflow-y-auto border-l-2 pl-3 text-xs text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      onScroll={({ currentTarget: b }) => { atBottom.current = b.scrollHeight - b.scrollTop - b.clientHeight < 16; }}
    >
      {steps.map((s, i) => s.type === "thinking" ? <p key={i} className="whitespace-pre-wrap">{s.text.trim()}</p> : (
        <div key={i} className="flex gap-1.5">
          {icons[s.state]}
          <p><span className="font-medium text-foreground">Sprawdzam: {s.label}</span>{s.detail && ` (${s.detail})`}</p>
        </div>
      ))}
    </div>
  );
}

const forms: Partial<Record<Intl.LDMLPluralRule, string>> = { one: "krok", few: "kroki" };
const stepCount = (n: number) => `${n} ${forms[new Intl.PluralRules("pl").select(n)] ?? "kroków"}`;

/** What Buddy did before answering: open while it works, folded away afterwards. */
export function BuddySteps({ steps, live }: { steps: Step[]; live: boolean }) {
  if (steps.length === 0) return null;
  if (live) return <div className="mb-2"><StepList steps={steps} follow /></div>;
  return (
    <details className="mb-2">
      <summary className="w-fit cursor-pointer rounded-sm text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">Tok myślenia ({stepCount(steps.length)})</summary>
      <div className="mt-2"><StepList steps={steps} follow={false} /></div>
    </details>
  );
}

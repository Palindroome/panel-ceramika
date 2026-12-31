"use client";

import { useEffect, useState } from "react";
import { PowerOff, Unplug } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { BuddyScreen, type AskBuddy } from "@/components/buddy-chat";
import { navCzlonek } from "@/components/nawigacja";
import { PustyStan } from "@/components/pusty-stan";
import { SkeletonTabeli } from "@/components/wczytywanie";
import { Button } from "@/components/ui/button";
import { DEMO_VIEWERS, type BuddySession } from "@/lib/buddy-api";
import { getSession, sendChat } from "@/lib/buddy-client";
import { DemoBar } from "./demo-bar";

type Viewer = (typeof DEMO_VIEWERS)[number];

const nav = navCzlonek.map((item) => (item.href === "/czlonek/buddy" ? { ...item, href: "/buddy-test" } : item));

function MemberBuddy({ viewer }: { viewer: Viewer }) {
  const [session, setSession] = useState<BuddySession | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    getSession(viewer.token, viewer.studio).then(
      (s) => { if (current) setSession(s); },
      (e: Error) => { if (current) setError(e.message); },
    );
    return () => { current = false; };
  }, [viewer, attempt]);

  const ask: AskBuddy = async (message, history) => {
    // The backend takes the studio from the token; only a guest names it.
    const answer = await sendChat(viewer.token, { message, history, ...(!viewer.token && { studio: viewer.studio }) });
    if (answer.forwarded) {
      // A failed refresh only leaves the list a little old; the answer itself is fine.
      getSession(viewer.token, viewer.studio).then(({ questions }) => setSession((s) => s && { ...s, questions }), () => {});
    }
    return answer;
  };

  let unavailable: React.ReactNode;
  if (error) {
    unavailable = (
      <PustyStan
        ikona={Unplug}
        tytul="Buddy jest niedostępny"
        opis={error}
        akcja={<Button size="sm" variant="outline" onClick={() => { setError(""); setAttempt((n) => n + 1); }}>Spróbuj ponownie</Button>}
      />
    );
  } else if (!session) {
    unavailable = <div className="px-5"><SkeletonTabeli /></div>;
  } else if (!session.enabled) {
    unavailable = <PustyStan ikona={PowerOff} tytul="Buddy jest wyłączony" opis="Pracownia wyłączyła Buddy'ego. Z pytaniami zwróć się do niej bezpośrednio." />;
  }

  return (
    <BuddyScreen
      ai
      name={session?.viewer?.name.split(" ")[0] ?? null}
      ask={ask}
      questions={viewer.token ? (session?.questions ?? []).map((q) => ({ ...q, status: "otwarte" })) : null}
      unavailable={unavailable}
    />
  );
}

export default function BuddyTest() {
  const [viewer, setViewer] = useState<Viewer>(DEMO_VIEWERS[0]);
  const [imie, opis] = viewer.label.split(", ");
  return (
    <>
      <DemoBar label="Jesteś jako" options={DEMO_VIEWERS} value={viewer} onChange={setViewer} link={{ href: "/buddy-test/pracownia", label: "Widok pracowni" }} />
      <AppShell nav={nav} rola={viewer.token ? "Członek" : "Gość"} uzytkownik={{ imie, inicjaly: imie[0], opis }}>
        {/* The key gives every person a fresh chat, so a late answer for the previous one has nowhere to land. */}
        <MemberBuddy key={viewer.label} viewer={viewer} />
      </AppShell>
    </>
  );
}

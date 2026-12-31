"use client";

import { useCallback, useEffect, useState } from "react";
import { BuddyChat, BuddyScreen, type BuddyAnswer } from "@/components/buddy-chat";
import { StatusBadge } from "@/components/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import type { Pytanie, Tresc } from "@/lib/types";

/** Proste dopasowanie: liczy wspólne słowa (min. 4 znaki) pytania z tytułem+opisem+body treści. */
function znajdzTrafienia(q: string, tresci: Tresc[]): Tresc[] {
  const slowa = q.toLowerCase().split(/[^a-ząćęłńóśźż0-9]+/).filter((s) => s.length >= 4);
  if (slowa.length === 0) return [];
  const ocenione = tresci
    .map((t) => {
      const tekst = `${t.tytul} ${t.opis} ${t.body}`.toLowerCase();
      const punkty = slowa.reduce((s, w) => s + (tekst.includes(w) ? 1 : 0), 0);
      return { t, punkty };
    })
    .filter((x) => x.punkty > 0)
    .sort((a, b) => b.punkty - a.punkty);
  return ocenione.slice(0, 2).map((x) => x.t);
}

export default function Buddy() {
  const { profil } = useAuth();
  const [tresci, setTresci] = useState<Tresc[]>([]);
  const [pytania, setPytania] = useState<Pytanie[]>([]);

  const wczytaj = useCallback(async () => {
    if (!profil) return;
    const [tr, py] = await Promise.all([
      supabase.from("tresci").select("*"),
      supabase.from("pytania").select("*").eq("autor_id", profil.id).order("id", { ascending: false }),
    ]);
    setTresci((tr.data as Tresc[]) ?? []);
    setPytania((py.data as Pytanie[]) ?? []);
  }, [profil]);

  useEffect(() => {
    wczytaj();
  }, [wczytaj]);

  async function zapiszPytanie(q: string) {
    if (!profil) return;
    await supabase.from("pytania").insert({ autor_id: profil.id, tresc: q, status: "otwarte" });
    await wczytaj();
  }

  async function odpowiedz(q: string): Promise<BuddyAnswer> {
    const trafienia = znajdzTrafienia(q, tresci);
    if (trafienia.length > 0) {
      const odp = trafienia.map((tr) => (tr.body ? `${tr.opis}\n\n${tr.body}` : tr.opis)).join("\n\n—\n\n");
      return { text: odp, sources: [{ title: trafienia.map((x) => x.tytul).join(" · ") }], forwarded: false };
    }
    void zapiszPytanie(q);
    return { text: "Nie mam tego jeszcze w bazie pracowni. Przekazałam pytanie pracowni. Odpowiedź pojawi się tutaj i w FAQ.", sources: [], forwarded: true };
  }

  const mojePytania = (
    <Card className="h-fit">
      <CardHeader><CardTitle className="text-base">Moje pytania do pracowni</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {pytania.length === 0 && <p className="text-sm text-muted-foreground">Jeszcze nic nie pytałaś. Pytania bez odpowiedzi w bazie trafiają tutaj.</p>}
        {pytania.map((p) => (
          <div key={p.id} className="space-y-1 border-b pb-3 text-sm last:border-b-0">
            <div className="flex items-start justify-between gap-2">
              <span className="min-w-0 font-medium wrap-anywhere">{p.tresc}</span>
              <StatusBadge value={p.status === "odpowiedziane" ? "opłacone" : "do zapłaty"}>{p.status}</StatusBadge>
            </div>
            {p.odpowiedz ? <p className="text-muted-foreground">{p.odpowiedz}</p> : <p className="text-xs text-muted-foreground">Czeka na odpowiedź pracowni.</p>}
          </div>
        ))}
      </CardContent>
    </Card>
  );

  return (
    <BuddyScreen side={mojePytania}>
      <BuddyChat name={profil?.imie.split(" ")[0] ?? null} ask={odpowiedz} />
    </BuddyScreen>
  );
}

"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { navPracownia } from "@/components/nawigacja";
import { Chronione, useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

function Shell({ children }: { children: React.ReactNode }) {
  const { profil } = useAuth();
  const pathname = usePathname();
  const [liczniki, setLiczniki] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!profil) return;
    let aktualny = true;
    async function pobierzLiczniki() {
      const [w, z, p] = await Promise.all([
        supabase.from("wypaly").select("id", { count: "exact", head: true }).in("status", ["przyjęte", "zaplanowane", "w piecu"]),
        supabase.from("zadania").select("id", { count: "exact", head: true }).eq("zrobione", false),
        supabase.from("pytania").select("id", { count: "exact", head: true }).eq("status", "otwarte"),
      ]);
      if (!aktualny) return;
      setLiczniki({
        "/pracownia/wypaly": w.count ?? 0,
        "/pracownia/zadania": z.count ?? 0,
        "/pracownia/tresci": p.count ?? 0,
      });
    }
    pobierzLiczniki();
    return () => { aktualny = false; };
  }, [profil, pathname]);

  const wlasciciel = profil?.rola === "wlasciciel";
  const widoczneNav = navPracownia
    .filter((n) => wlasciciel || !n.tylkoWlasciciel)
    .map(({ href, label, icon }) => ({ href, label, icon }));
  const imie = profil?.imie || "Pracownia";
  const inicjaly = imie
    .split(" ")
    .map((s) => s[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  return (
    <AppShell
      nav={widoczneNav}
      rola="Pracownia"
      uzytkownik={{ imie, inicjaly, opis: wlasciciel ? "Właściciel" : "Pracownik", avatarUrl: profil?.avatar_url }}
      liczniki={liczniki}
    >
      {children}
    </AppShell>
  );
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <Chronione rola="wlasciciel">
      <Shell>{children}</Shell>
    </Chronione>
  );
}

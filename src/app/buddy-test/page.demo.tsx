"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import CzlonekLayout from "@/app/czlonek/layout";
import { AppShell } from "@/components/app-shell";
import { BuddyAi } from "@/components/buddy-ai";
import { navCzlonek } from "@/components/nawigacja";
import { usePerson } from "@/demo/person";

export default function BuddyTest() {
  const person = usePerson();
  const router = useRouter();
  const owner = person?.role === "owner";

  useEffect(() => {
    if (owner) router.replace("/buddy-test/pracownia/");
  }, [owner, router]);

  if (!person?.studio) return null;
  const buddy = <BuddyAi token={person.token} studio={person.studio} storageKey={`buddy-rozmowa:${person.id}`} />;
  if (person.role === "member") return <CzlonekLayout>{buddy}</CzlonekLayout>;
  const [imie, opis] = person.label.split(", ");
  return (
    <AppShell nav={navCzlonek.filter((item) => item.label === "Buddy")} rola="Gość" uzytkownik={{ imie, inicjaly: imie[0], opis }}>
      {buddy}
    </AppShell>
  );
}

"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { BuddyPanel } from "@/components/buddy-panel";
import { navPracownia } from "@/components/nawigacja";
import { DEMO_OWNERS } from "@/lib/buddy-api";
import { DemoBar } from "../demo-bar";

const nav = navPracownia.flatMap((item) =>
  item.href === "/pracownia/tresci" ? [item, { href: "/buddy-test/pracownia", label: "Buddy", icon: Sparkles }] : [item],
);

export default function BuddyPanelTest() {
  const [owner, setOwner] = useState<(typeof DEMO_OWNERS)[number]>(DEMO_OWNERS[0]);
  return (
    <>
      <DemoBar label="Pracownia" options={DEMO_OWNERS} value={owner} onChange={setOwner} link={{ href: "/buddy-test", label: "Widok członka" }} />
      <AppShell nav={nav} rola="Pracownia" uzytkownik={{ imie: owner.label, inicjaly: owner.label[0], opis: "Właściciel" }}>
        <BuddyPanel key={owner.token} token={owner.token} />
      </AppShell>
    </>
  );
}

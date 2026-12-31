import { Sparkles } from "lucide-react";
import * as panel from "../components/nawigacja";

/** Replaces src/components/nawigacja.ts in demo mode (see next.config.ts): "Buddy" opens the test screens. */

export const navCzlonek: typeof panel.navCzlonek = panel.navCzlonek.map((item) => (item.href === "/czlonek/buddy" ? { ...item, href: "/buddy-test" } : item));

export const navPracownia: typeof panel.navPracownia = panel.navPracownia.flatMap((item) =>
  item.href === "/pracownia/tresci" ? [item, { href: "/buddy-test/pracownia", label: "Buddy", icon: Sparkles, tylkoWlasciciel: true }] : [item],
);

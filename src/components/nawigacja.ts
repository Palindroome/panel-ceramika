import {
  BadgeDollarSign, BookOpen, CalendarDays, ClipboardList, Flame, GraduationCap, Hammer, Images, LayoutDashboard,
  Package, Palette, Receipt, Settings, Sparkles, Upload, Users, Users2,
} from "lucide-react";
import type { NavItem } from "@/components/app-shell";

// Kept outside the layouts, because a Next layout file may not export anything else.

export const navCzlonek: NavItem[] = [
  { href: "/czlonek", label: "Moje prace", icon: Hammer },
  { href: "/czlonek/rachunek", label: "Rachunek", icon: Receipt },
  { href: "/czlonek/kursy", label: "Kursy", icon: GraduationCap },
  { href: "/czlonek/warsztaty", label: "Warsztaty", icon: CalendarDays },
  { href: "/czlonek/wiki", label: "Wiki", icon: BookOpen },
  { href: "/czlonek/buddy", label: "Buddy", icon: Sparkles },
  { href: "/czlonek/galeria", label: "Galeria i outlet", icon: Images },
];

export const navPracownia: (NavItem & { tylkoWlasciciel?: boolean })[] = [
  { href: "/pracownia", label: "Pulpit", icon: LayoutDashboard },
  { href: "/pracownia/wypaly", label: "Wypały", icon: Flame },
  { href: "/pracownia/zadania", label: "Do zrobienia", icon: ClipboardList },
  { href: "/pracownia/warsztaty", label: "Warsztaty", icon: CalendarDays },
  { href: "/pracownia/klienci", label: "Abonenci", icon: Users },
  { href: "/pracownia/magazyn", label: "Magazyn", icon: Package },
  { href: "/pracownia/szkliwa", label: "Biblioteka szkliw", icon: Palette },
  { href: "/pracownia/tresci", label: "Treści pracowni", icon: BookOpen },
  { href: "/pracownia/zespol", label: "Zespół", icon: Users2, tylkoWlasciciel: true },
  { href: "/pracownia/cennik", label: "Cennik", icon: BadgeDollarSign },
  { href: "/pracownia/import", label: "Import danych", icon: Upload, tylkoWlasciciel: true },
  { href: "/pracownia/ustawienia", label: "Ustawienia", icon: Settings, tylkoWlasciciel: true },
];

// Made-up members and records in the panel's own table shapes. Dates are relative to today.
import type { Cennik, Oplata, Praca, SzkliwoCennik, Warsztat, Wypal, ZapisWarsztat } from "@/lib/types";
import type { Viewer } from "../src/types.ts";

/** Works only on this machine: the server listens on the loopback address. */
export const DEMO_TOKENS: Record<string, Viewer> = {
  "demo-anna": { id: "anna", name: "Anna Testowa", studioId: "dwa-wypaly", role: "member" },
  "demo-bartek": { id: "bartek", name: "Bartek Testowy", studioId: "dwa-wypaly", role: "member" },
  "demo-celina": { id: "celina", name: "Celina Testowa", studioId: "przykladowa", role: "member" },
  "demo-owner-dwa-wypaly": { id: "owner-1", name: "Właściciel testowy", studioId: "dwa-wypaly", role: "owner" },
  "demo-owner-przykladowa": { id: "owner-2", name: "Właściciel testowy", studioId: "przykladowa", role: "owner" },
};

type InStudio<T> = T & { pracownia_id: string };
export type PanelTables = {
  prace: InStudio<Praca>[];
  wypaly: InStudio<Wypal>[];
  oplaty: InStudio<Oplata>[];
  cennik: InStudio<Cennik>[];
  szkliwa_cennik: InStudio<SzkliwoCennik>[];
  warsztaty: InStudio<Warsztat>[];
  zapisy_warsztaty: InStudio<ZapisWarsztat>[];
};

export function demoPanel(today: string): PanelTables {
  const day = (offset: number) => new Date(Date.parse(`${today}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
  const D = "dwa-wypaly";
  const P = "przykladowa";
  const work = (id: number, pracownia_id: string, czlonek_id: string, tytul: string, status: Praca["status"], utworzono: string, glina_kg: number, wlasna_glina = false): InStudio<Praca> => ({
    id, pracownia_id, czlonek_id, tytul, co: tytul.split(" ")[0].toLowerCase(), metoda: "lepienie", status, utworzono, glina_kg, wlasna_glina, notatka: "", tagi: [], zadania: [], foto_url: null,
  });
  const firing = (id: number, pracownia_id: string, czlonek_id: string, praca_id: number, etap: 1 | 2, kg: number, status: Wypal["status"], data: string, extra: Partial<Wypal> = {}): InStudio<Wypal> => ({
    id, pracownia_id, czlonek_id, praca_id, etap, kg, status, data, asap: false, zlecony: false, cienka: false, tylko1: false, szkliwa: [], wlasne_szkliwa: false, termin: null, dostawa: "odbiór", odbiorca: "", zuzycie_szkliwa: null, zgubiony: false, ...extra,
  });
  return {
    prace: [
      work(1, D, "anna", "Kubek w paski", "1 wypał in progress", day(-12), 0.6),
      work(2, D, "anna", "Miska na owoce", "2 wypał in progress", day(-30), 1.5),
      work(3, D, "anna", "Wazon wysoki", "przed 1 wypałem", day(-2), 2),
      work(4, D, "bartek", "Talerz obiadowy", "1 wypał in progress", day(-5), 0.9, true),
      work(5, P, "celina", "Czajnik zielony", "2 wypał in progress", day(-20), 1.8),
    ],
    wypaly: [
      firing(11, D, "anna", 1, 1, 0.5, "do odbioru", day(-10), { termin: day(4) }),
      firing(12, D, "anna", 2, 1, 1.2, "rozliczone", day(-28), { termin: day(-14) }),
      firing(13, D, "anna", 2, 2, 1.2, "w piecu", day(-6), { termin: day(8), szkliwa: ["Celadon"] }),
      firing(14, D, "bartek", 4, 1, 0.8, "przyjęte", day(-3), { termin: day(0), asap: true }),
      firing(15, P, "celina", 5, 2, 1.5, "zaplanowane", day(-4), { termin: day(10), szkliwa: ["Miętowe"] }),
    ],
    oplaty: [
      { id: 1, pracownia_id: D, czlonek_id: "anna", klucz: "G-2", kwota: 18, oplacone_at: day(-20) },
      { id: 2, pracownia_id: D, czlonek_id: "anna", klucz: "W1-12", kwota: 18, oplacone_at: day(-20) },
    ],
    cennik: [
      { id: 1, pracownia_id: D, glina_kg: 12, biskwit_kg: 15, szkliwny_kg: 20, asap_procent: 50, limit_polki_dni: 30, szkliwo_g_kg: 0 },
      { id: 2, pracownia_id: P, glina_kg: 10, biskwit_kg: 11, szkliwny_kg: 17, asap_procent: 30, limit_polki_dni: 14, szkliwo_g_kg: 0 },
    ],
    szkliwa_cennik: [
      { id: 1, pracownia_id: D, nazwa: "Celadon", typ: "fluidowe", porcja: 100, jednostka: "ml", cena: 12, aktywne: true, zuzycie_g_kg: 120 },
      { id: 2, pracownia_id: D, nazwa: "Tenmoku", typ: "fluidowe", porcja: 100, jednostka: "ml", cena: 14, aktywne: true, zuzycie_g_kg: 0 },
      { id: 3, pracownia_id: D, nazwa: "Stare szkliwo", typ: "proszkowe", porcja: 50, jednostka: "g", cena: 5, aktywne: false, zuzycie_g_kg: 0 },
      { id: 4, pracownia_id: P, nazwa: "Miętowe", typ: "fluidowe", porcja: 100, jednostka: "ml", cena: 9, aktywne: true, zuzycie_g_kg: 0 },
    ],
    warsztaty: [
      { id: 1, pracownia_id: D, tytul: "Szkliwienie krok po kroku", data: `${day(9)}T17:00:00`, data_opis: "17:00–20:00", miejsca: 8, cena: 180, opis: "" },
      { id: 2, pracownia_id: D, tytul: "Dekorowanie angobą", data: `${day(-15)}T17:00:00`, data_opis: "17:00–19:00", miejsca: 8, cena: 150, opis: "" },
      { id: 3, pracownia_id: P, tytul: "Raku w plenerze", data: `${day(20)}T12:00:00`, data_opis: "12:00–18:00", miejsca: 6, cena: 260, opis: "" },
    ],
    zapisy_warsztaty: [
      { id: 1, pracownia_id: D, warsztat_id: 1, czlonek_id: "anna", imie: "Anna Testowa", email: "anna@example.com", oplacone: false, obecnosc: false, created_at: day(-3) },
      { id: 2, pracownia_id: D, warsztat_id: 2, czlonek_id: "anna", imie: "Anna Testowa", email: "anna@example.com", oplacone: true, obecnosc: true, created_at: day(-25) },
      { id: 3, pracownia_id: P, warsztat_id: 3, czlonek_id: "celina", imie: "Celina Testowa", email: "celina@example.com", oplacone: true, obecnosc: false, created_at: day(-1) },
    ],
  };
}

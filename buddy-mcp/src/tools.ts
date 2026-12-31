import { z } from "zod";
import { kosztSzkliw, rachunekZPrac } from "../../src/lib/rachunek.ts";
import { SITES, today } from "./config.ts";
import { GUIDES, TASKS } from "./instructions.ts";
import { readPanel } from "./panel.ts";
import { docText, readStudio } from "./store.ts";
import { sameWord, words } from "./text.ts";
import type { Offer, Viewer } from "./types.ts";

export type ToolContext = { studioId: string; viewer: Viewer | null };
type Tool = {
  name: string;
  /** Shown to the studio's owner. */
  label: string;
  summary: string;
  membersOnly: boolean;
  /** Shown to the model. */
  description: string;
  schema: z.ZodObject;
  run: (context: ToolContext, args: never) => unknown;
};

function tool<S extends z.ZodObject>(t: Omit<Tool, "schema" | "run"> & { schema: S; run: (context: ToolContext, args: z.infer<S>) => unknown }): Tool {
  return t as unknown as Tool;
}

/** Thrown for problems the model can fix or explain; the message goes back to it. */
export class ToolError extends Error {}

const PASSAGE_LENGTH = 700;
const PAGE_LENGTH = 6000;
const zl = (n: number) => Math.round(n * 100) / 100;

const approvedDocs = (studioId: string) => readStudio(studioId).docs.filter((d) => d.status === "approved");

/** A past course can still be "in stock" in the shop, so the dates decide. */
const isPast = (offer: Offer) => offer.dates.length > 0 && offer.dates.at(-1)! < today();
const pastNote = "Ten termin już minął. Nie proponuj zapisów.";

function passages(text: string): string[] {
  const result: string[] = [];
  let current = "";
  for (const line of text.split("\n")) {
    if (current && current.length + line.length > PASSAGE_LENGTH) {
      result.push(current);
      current = "";
    }
    current += (current ? "\n" : "") + line;
  }
  return current ? [...result, current] : result;
}

function memberOf(context: ToolContext): Viewer {
  if (context.viewer?.role !== "member" || context.viewer.studioId !== context.studioId) throw new ToolError("To narzędzie działa tylko dla zalogowanych członków pracowni.");
  return context.viewer;
}

export const TOOLS: Tool[] = [
  tool({
    name: "search_knowledge",
    label: "Wyszukiwanie w treściach",
    summary: "Szuka odpowiedzi w zatwierdzonych stronach pracowni.",
    membersOnly: false,
    description: "Search the studio's approved website content (contact, rules, vouchers, workshop descriptions, blog). Use Polish keywords. Returns the best passages with page ids.",
    schema: z.object({ query: z.string().min(2).max(200).describe("Polish keywords, e.g. 'odbiór prac po wypale'") }),
    run({ studioId }, { query }) {
      const wanted = [...new Set(words(query))];
      const offers = new Map(readStudio(studioId).offers.map((o) => [o.id, o]));
      const hits = (text: string) => {
        const found = [...new Set(words(text))];
        return new Set(wanted.filter((w) => found.some((f) => sameWord(w, f))));
      };
      const all = approvedDocs(studioId).flatMap((doc) => {
        const title = hits(doc.title);
        return passages(docText(doc)).map((text) => ({ doc, text, title, words: hits(`${doc.title} ${text}`) }));
      });
      // Rare words say more about what is being asked than common ones.
      const weight = new Map(wanted.map((w) => [w, Math.log(1 + all.length / (1 + all.filter((p) => p.words.has(w)).length))]));
      const best = all
        .map((p) => ({ ...p, score: wanted.reduce((sum, w) => sum + (p.words.has(w) ? weight.get(w)! * (p.title.has(w) ? 2 : 1) : 0), 0) }))
        .filter((p) => p.score > 0)
        .sort((a, b) => b.score - a.score)
        // At most two passages per page, so one long page (shop terms) can't crowd out the rest.
        .filter((p, i, sorted) => sorted.slice(0, i).filter((q) => q.doc === p.doc).length < 2)
        .slice(0, 5);
      if (!best.length) return { results: [], note: "Brak wyników. Spróbuj innych słów albo powiedz, że nie ma tej informacji." };
      return {
        results: best.map(({ doc, text }) => {
          const offer = offers.get(doc.id);
          return { id: doc.id, title: doc.title, url: doc.url, text, ...(offer && isPast(offer) ? { note: pastNote } : {}) };
        }),
      };
    },
  }),
  tool({
    name: "get_page",
    label: "Czytanie całej strony",
    summary: "Otwiera pełną treść zatwierdzonej strony.",
    membersOnly: false,
    description: "Read a whole approved page by the id returned from search_knowledge or check_workshops. Long pages come in parts.",
    schema: z.object({ id: z.string().max(200), part: z.number().int().min(1).default(1) }),
    run({ studioId }, { id, part }) {
      const doc = approvedDocs(studioId).find((d) => d.id === id);
      if (!doc) throw new ToolError("Nie ma takiej strony. Użyj id z wyników wyszukiwania.");
      const text = docText(doc);
      const parts = Math.max(1, Math.ceil(text.length / PAGE_LENGTH));
      const offer = readStudio(studioId).offers.find((o) => o.id === id);
      return { id, title: doc.title, url: doc.url, part, parts, text: text.slice((part - 1) * PAGE_LENGTH, part * PAGE_LENGTH), ...(offer && isPast(offer) ? { note: pastNote } : {}) };
    },
  }),
  tool({
    name: "check_workshops",
    label: "Warsztaty i wolne miejsca",
    summary: "Podaje aktualne warsztaty, ceny i wolne miejsca ze sklepu pracowni.",
    membersOnly: false,
    description: "List the studio's current workshops, weekly classes and vouchers with prices in PLN, free places, weekday groups and dates. Courses in already_over have ended and can't be booked. places null means the number is unknown.",
    schema: z.object({ kind: z.enum(["weekly", "one-off", "voucher"]).optional().describe("weekly = zajęcia cykliczne, one-off = jednorazowe, voucher = bon podarunkowy") }),
    run({ studioId }, { kind }) {
      const state = readStudio(studioId);
      const approved = new Set(approvedDocs(studioId).map((d) => d.id));
      const all = state.offers.filter((o) => approved.has(o.id) && (!kind || o.kind === kind));
      const offers = all.filter((o) => !isPast(o));
      return {
        as_of: state.fetchedAt?.slice(0, 10) ?? null,
        note: "Miejsca i ceny są z dnia as_of, nie na żywo. Przed zapisem trzeba je sprawdzić na stronie.",
        offers: offers.map((o) => ({
          id: o.id, title: o.title, url: o.url, kind: o.kind, price_from: o.priceFrom,
          // Sold-out groups sit next to the open ones, because models miss them in a field of their own.
          ...(o.variants.length || o.unavailableVariants.length
            ? { groups: [...o.variants.map((v) => (v.places === 0 ? { ...v, status: "brak miejsc" } : v)), ...o.unavailableVariants.map((name) => ({ name, places: 0, status: "brak miejsc" }))] }
            : { places: o.places }),
          ...(o.dates.length ? { dates: o.dates } : {}),
        })),
        already_over: all.filter(isPast).map((o) => ({ title: o.title, ended: o.dates.at(-1) })),
      };
    },
  }),
  tool({
    name: "get_instructions",
    label: "Instrukcje obsługi panelu",
    summary: "Tłumaczy, jak samodzielnie zrobić coś w panelu.",
    membersOnly: false,
    description: "Steps for doing something in the member panel. Use it whenever someone wants to add, submit, change, delete, sign up for or publish something: you cannot do it for them. If no task matches, don't pick a similar one: say you have no instructions for it.",
    schema: z.object({ task: z.enum(TASKS) }),
    run: (_context, { task }) => ({ title: GUIDES[task].title, url: GUIDES[task].path, steps: GUIDES[task].steps, ...(GUIDES[task].note ? { note: GUIDES[task].note } : {}) }),
  }),
  tool({
    name: "get_my_works",
    label: "Prace członka",
    summary: "Podaje zalogowanej osobie jej prace i etap wypału.",
    membersOnly: true,
    description: "The logged-in member's own pieces with their firing stage and status. A piece can be collected only when ready_for_pickup is true.",
    schema: z.object({}),
    run(context) {
      const { works, firings } = readPanel(memberOf(context));
      return {
        today: today(),
        works: works.map((w) => {
          const last = firings.filter((f) => f.praca_id === w.id).sort((a, b) => b.id - a.id)[0];
          return {
            title: w.tytul, status: w.status, started: w.utworzono,
            ready_for_pickup: last?.status === "do odbioru" && !last.zgubiony,
            firing: last ? { stage: last.etap, status: last.status, submitted: last.data, expected_by: last.termin, express: last.asap, ...(last.zgubiony ? { lost: "zgłoszona jako zaginiona, pracownia szuka" } : {}) } : null,
          };
        }),
        url: "/czlonek",
      };
    },
  }),
  tool({
    name: "get_my_bill",
    label: "Rachunek członka",
    summary: "Podaje zalogowanej osobie jej należności i opłacone pozycje.",
    membersOnly: true,
    description: "The logged-in member's own bill in PLN: total to pay, unpaid and paid items. Quote the amounts exactly and never add them up yourself.",
    schema: z.object({}),
    run(context) {
      const panel = readPanel(memberOf(context));
      const items = rachunekZPrac(panel.works, panel.firings, panel.prices, panel.glazes, new Set(panel.payments.map((p) => p.klucz)));
      const line = (p: (typeof items)[number]) => ({ work: p.praca, item: p.opis, quantity: p.ilosc, date: p.data, amount: p.kwota });
      const unpaid = items.filter((p) => !p.oplacone);
      const paid = items.filter((p) => p.oplacone);
      const sum = (rows: typeof items) => zl(rows.reduce((s, p) => s + p.kwota, 0));
      return { currency: "PLN", to_pay: sum(unpaid), unpaid: unpaid.map(line), paid_total: sum(paid), paid: paid.map(line), url: "/czlonek/rachunek" };
    },
  }),
  tool({
    name: "estimate_firing_cost",
    label: "Kalkulator wypału",
    summary: "Liczy koszt wypału według cennika pracowni.",
    membersOnly: true,
    description: "Cost of firing one piece from the studio's price list, in PLN. Stage 1 is the bisque firing, stage 2 the glaze firing. If the weight is missing, ask for it.",
    schema: z.object({
      kg: z.number().positive().max(100),
      stage: z.union([z.literal(1), z.literal(2)]),
      express: z.boolean().default(false).describe("ASAP"),
      glazes: z.array(z.string().max(80)).max(10).default([]).describe("Studio glazes, stage 2 only. Leave empty when the member uses their own."),
    }),
    run(context, { kg, stage, express, glazes }) {
      const { prices, glazes: list } = readPanel(memberOf(context));
      const active = list.filter((g) => g.aktywne);
      const names = (stage === 2 ? glazes : []).map((wanted) => {
        const match = active.find((g) => g.nazwa.toLowerCase() === wanted.trim().toLowerCase());
        if (!match) throw new ToolError(`Nie ma szkliwa „${wanted}”. Dostępne: ${active.map((g) => g.nazwa).join(", ")}.`);
        return match.nazwa;
      });
      const rate = stage === 1 ? prices.biskwit_kg : prices.szkliwny_kg;
      const firing = zl(kg * rate * (express ? 1 + prices.asap_procent / 100 : 1));
      const glazeCosts = kosztSzkliw(kg, [...new Set(names)], false, prices, active);
      return {
        currency: "PLN", rate_per_kg: rate, ...(express ? { express_surcharge_percent: prices.asap_procent } : {}), firing,
        glazes: glazeCosts.map((g) => ({ name: g.nazwa, amount: g.kwota, quantity: g.opisIlosci })),
        total: zl(firing + glazeCosts.reduce((s, g) => s + g.kwota, 0)),
        ...(stage === 2 && !names.length ? { note: `Bez szkliw pracowni. Dostępne: ${active.map((g) => g.nazwa).join(", ")}.` } : {}),
      };
    },
  }),
  tool({
    name: "get_my_workshops",
    label: "Zapisy członka na warsztaty",
    summary: "Podaje zalogowanej osobie warsztaty, na które jest zapisana.",
    membersOnly: true,
    description: "Workshops the logged-in member is signed up for, with date, price and whether it is paid.",
    schema: z.object({}),
    run(context) {
      const { signups, workshops } = readPanel(memberOf(context));
      const rows = signups.flatMap((s) => {
        const w = workshops.find((x) => x.id === s.warsztat_id);
        return w ? [{ title: w.tytul, date: w.data?.slice(0, 10) ?? null, time: w.data_opis, price: w.cena, paid: s.oplacone }] : [];
      });
      const upcoming = (r: (typeof rows)[number]) => !r.date || r.date >= today();
      return { upcoming: rows.filter(upcoming), past: rows.filter((r) => !upcoming(r)), url: "/czlonek/warsztaty" };
    },
  }),
];

/** The tools this caller may use: member tools need a member of this studio, and the owner can switch any tool off. */
export function availableTools({ studioId, viewer }: ToolContext): Tool[] {
  const { settings } = readStudio(studioId);
  if (!SITES[studioId] || !settings.enabled) return [];
  const isMember = viewer?.role === "member" && viewer.studioId === studioId;
  return TOOLS.filter((t) => (isMember || !t.membersOnly) && !settings.disabledTools.includes(t.name));
}

import assert from "node:assert/strict";
import { test } from "node:test";
import { S } from "./setup.ts";
import { SITES, siteDir } from "../src/config.ts";
import { readSite } from "../src/import-site.ts";
import { findDates, htmlToText, sameWord, words } from "../src/text.ts";

const site = readSite(siteDir(S), SITES[S]);
const offer = (id: string) => site.offers.find((o) => o.id === id)!;

test("keeps useful pages and drops shop, empty and non-workshop ones", () => {
  assert.deepEqual(site.docs.map((d) => d.id).sort(), ["impreza-firmowa", "jak-szkliwic", "kontakt", "kurs-marzec", "kurs-wrzesien", "voucher", "zajecia-co-tydzien", "zasady"]);
});

test("reads prices, free places and sold-out groups", () => {
  assert.deepEqual(offer("zajecia-co-tydzien").variants, [{ name: "Wtorek 18:00 – 20:00", price: 320, places: 2 }]);
  assert.deepEqual(offer("zajecia-co-tydzien").unavailableVariants, ["Czwartek 18:00 – 20:00"]);
  assert.equal(offer("kurs-marzec").places, 3);
  assert.equal(offer("voucher").places, null, "unknown is not zero");
  assert.equal(offer("impreza-firmowa").priceFrom, null, "0 zł means a quote, not free");
});

test("strips scripts and forms from page text", () => {
  const text = htmlToText('<style>x{}</style><p>Cena&nbsp;10&#8211;20&nbsp;zł</p><script>alert(1)</script><form>Wyślij</form>');
  assert.equal(text, "Cena 10–20 zł");
});

test("finds Polish dates and picks the nearest year", () => {
  assert.deepEqual(findDates("daty: 6, 13 stycznia oraz 25-27 września", "2026-12-31"), ["2026-09-25", "2026-09-27", "2027-01-06", "2027-01-13"]);
  assert.deepEqual(findDates("31 lutego, 5 maja 2030", "2026-12-31"), ["2030-05-05"]);
});

test("matches Polish word forms", () => {
  const same = (a: string, b: string) => sameWord(words(a)[0], words(b)[0]);
  for (const [a, b] of [["szkliwo", "szkliwa"], ["glina", "glinę"], ["wypał", "wypale"], ["godziny", "godzinach"], ["voucher", "vouchery"], ["koło", "kole"], ["odbiór", "odbioru"]]) assert.ok(same(a, b), `${a} / ${b}`);
  for (const [a, b] of [["praca", "prawo"], ["wypał", "wypoczynek"], ["glina", "głowa"]]) assert.ok(!same(a, b), `${a} / ${b}`);
});

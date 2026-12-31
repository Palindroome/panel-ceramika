const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", bdquo: "„", rdquo: "”", ldquo: "“" };

export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([\da-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (whole, name) => ENTITIES[name.toLowerCase()] ?? whole)
    .replace(/\u00a0/g, " ");
}

/** HTML to plain text. Drops scripts and forms, and long lines that repeat (page-builder menus). */
export function htmlToText(html: string): string {
  const text = decodeEntities(
    html
      .replace(/<(script|style|form|noscript)\b[\s\S]*?<\/\1>/gi, "")
      .replace(/<li\b[^>]*>/gi, "\n- ")
      .replace(/<\/(p|li|h\d|div|tr|ul|ol)>|<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  );
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.replace(/[ \t]+/g, " ").trim();
    if (!line || line === "-" || (line.length > 25 && seen.has(line))) continue;
    seen.add(line);
    lines.push(line);
  }
  return lines.join("\n");
}

const MONTHS = ["stycznia", "lutego", "marca", "kwietnia", "maja", "czerwca", "lipca", "sierpnia", "września", "października", "listopada", "grudnia"];
const DATE_RE = new RegExp(`(\\d{1,2}(?:\\s*(?:,|-|–|i)\\s*\\d{1,2})*)\\s+(${MONTHS.join("|")})(?:\\s+(20\\d\\d))?`, "gi");

/**
 * Finds dates such as "6, 13, 20 stycznia" or "25-27 września" and returns them as sorted ISO days.
 * Sites rarely state the year, so the one closest to the download date is used.
 */
export function findDates(text: string, fetchedAt: string): string[] {
  const base = new Date(`${fetchedAt.slice(0, 10)}T00:00:00Z`);
  const found = new Set<string>();
  for (const [, days, month, year] of text.matchAll(DATE_RE)) {
    const m = MONTHS.indexOf(month.toLowerCase());
    for (const day of days.match(/\d+/g)!.map(Number)) {
      const years = year ? [Number(year)] : [-1, 0, 1].map((d) => base.getUTCFullYear() + d);
      const dates = years.map((y) => new Date(Date.UTC(y, m, day))).filter((d) => d.getUTCMonth() === m && d.getUTCDate() === day);
      dates.sort((a, b) => Math.abs(+a - +base) - Math.abs(+b - +base));
      if (dates[0]) found.add(dates[0].toISOString().slice(0, 10));
    }
  }
  return [...found].sort();
}

const STOP = new Set("jak jaka jaki jakie czy gdzie kiedy ile mogę można jest są się dla moja moje mój przez przy oraz albo lub nie tak the and pracownia pracowni pracownię proszę chcę chciałbym chciałabym macie".split(" "));

/** Lower-cased words without Polish diacritics, short words and filler. */
export function words(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\d]+/gu) ?? [])
    .filter((w) => w.length >= 3 && !STOP.has(w))
    .map((w) => w.replaceAll("ł", "l").normalize("NFD").replace(/\p{M}/gu, ""));
}

/** Whether two words are probably forms of the same Polish word: a shared beginning and a short differing end. */
export function sameWord(a: string, b: string): boolean {
  let shared = 0;
  while (shared < a.length && a[shared] === b[shared]) shared++;
  const [short, long] = a.length < b.length ? [a.length, b.length] : [b.length, a.length];
  return shared >= Math.min(4, Math.max(3, short - 1)) && short - shared <= 2 && long - shared <= 4;
}

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { decodeEntities, findDates, htmlToText } from "./text.ts";
import type { Doc, Offer } from "./types.ts";

// The parts of the public WordPress and WooCommerce Store API responses that are used here.
type WpPage = { slug: string; link: string; modified: string; title: { rendered: string }; content: { rendered: string } };
type WcProduct = {
  id: number;
  parent: number;
  slug: string;
  name: string;
  type: string;
  permalink: string;
  variation: string;
  short_description: string;
  description: string;
  is_in_stock: boolean;
  stock_availability?: { text: string };
  prices: { price: string; currency_minor_unit: number };
  categories: { slug: string }[];
  attributes: { terms: { name: string }[] }[];
};

const MIN_PAGE_LENGTH = 200;

const price = (p: WcProduct) => Number(p.prices.price) / 10 ** p.prices.currency_minor_unit || null; // 0 means "ask us"

function places(p: WcProduct): number | null {
  if (!p.is_in_stock) return 0;
  const match = decodeEntities(p.stock_availability?.text ?? "").match(/^(\d+) w magazynie/);
  return match ? Number(match[1]) : null;
}

const normalise = (s: string) => s.toLowerCase().replace(/[^\p{L}\d]/gu, "");

/** Turns a downloaded copy of a site into documents and offers. Never touches the network. */
export function readSite(dir: string, options: { skipPages: string[]; offerCategory: string }): { fetchedAt: string; docs: Omit<Doc, "status" | "editedText">[]; offers: Offer[] } {
  if (!existsSync(join(dir, "pages.json"))) throw new Error(`No downloaded copy of the site in ${dir}. Run "npm run fetch-site" first.`);
  const read = <T>(name: string): T[] => JSON.parse(readFileSync(join(dir, name), "utf8"));
  const fetchedAt = readFileSync(join(dir, "fetched_at.txt"), "utf8").trim();
  const docs: Omit<Doc, "status" | "editedText">[] = [];
  const offers: Offer[] = [];

  for (const [file, type] of [["pages.json", "page"], ["posts.json", "blog"]] as const) {
    for (const p of read<WpPage>(file)) {
      const text = htmlToText(p.content.rendered);
      if (options.skipPages.includes(p.slug) || text.length < MIN_PAGE_LENGTH) continue;
      docs.push({ id: p.slug, type, title: decodeEntities(p.title.rendered), url: p.link, modified: p.modified.slice(0, 10), sourceText: text });
    }
  }

  const variations = read<WcProduct>("variations.json");
  for (const p of read<WcProduct>("products.json")) {
    const categories = p.categories.map((c) => c.slug);
    if (!categories.includes(options.offerCategory)) continue;
    const title = decodeEntities(p.name);
    const text = `${htmlToText(p.short_description)}\n\n${htmlToText(p.description)}`.trim();
    const variants = variations
      .filter((v) => v.parent === p.id)
      .map((v) => ({ name: decodeEntities(v.variation).replace(/^[^:]+:\s*/, ""), price: price(v), places: places(v) }));
    // The API leaves sold-out variants out, but still lists them among the product's attributes.
    const allNames = p.type === "variable" && p.attributes.length === 1 ? p.attributes[0].terms.map((t) => decodeEntities(t.name)) : [];
    offers.push({
      id: p.slug,
      title,
      url: p.permalink,
      kind: categories.includes("warsztaty-cykliczne") ? "weekly" : categories.includes("voucher") ? "voucher" : "one-off",
      priceFrom: price(p),
      places: p.type === "variable" ? null : places(p),
      variants,
      unavailableVariants: allNames.filter((n) => !variants.some((v) => normalise(v.name) === normalise(n))),
      dates: findDates(text, fetchedAt),
    });
    docs.push({ id: p.slug, type: "offer", title, url: p.permalink, modified: null, sourceText: text });
  }
  return { fetchedAt, docs, offers };
}

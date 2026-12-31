// Downloads a studio's public WordPress/WooCommerce JSON once: npm run fetch-site -- <studio-id> [--force]
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SITES, siteDir } from "./config.ts";

const [studioId = "", flag] = process.argv.slice(2);
const site = SITES[studioId];
if (site?.source !== "download") throw new Error(`Usage: npm run fetch-site -- <${Object.keys(SITES).filter((id) => SITES[id].source === "download").join("|")}> [--force]`);

const dir = siteDir(studioId);
if (existsSync(join(dir, "fetched_at.txt")) && flag !== "--force") {
  console.log(`Already downloaded to ${dir}. Use --force to download it again.`);
  process.exit(0);
}
mkdirSync(dir, { recursive: true });

const endpoints = {
  "pages.json": "/wp-json/wp/v2/pages?per_page=100",
  "posts.json": "/wp-json/wp/v2/posts?per_page=100",
  "products.json": "/wp-json/wc/store/v1/products?per_page=100",
  "variations.json": "/wp-json/wc/store/v1/products?type=variation&per_page=100",
};
for (const [file, path] of Object.entries(endpoints)) {
  const res = await fetch(site.website + path, { signal: AbortSignal.timeout(40_000) });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  if (Number(res.headers.get("x-wp-totalpages")) > 1) console.warn(`${path}: more than 100 entries, only the first 100 were saved`);
  writeFileSync(join(dir, file), await res.text());
  await new Promise((resolve) => setTimeout(resolve, 2000)); // go easy on a small studio's server
}
writeFileSync(join(dir, "fetched_at.txt"), new Date().toISOString());
console.log(`Saved to ${dir}`);

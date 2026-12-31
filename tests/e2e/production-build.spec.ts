import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

test("the normal build has no demo route or demo identity and uses the live database", () => {
  test.setTimeout(180_000);
  const env = { ...process.env };
  delete env.NEXT_PUBLIC_BUDDY_DEMO;
  delete env.NEXT_PUBLIC_BUDDY_URL;
  execFileSync("npm", ["run", "build"], { env, stdio: "pipe" });

  const files = readdirSync("out", { recursive: true, encoding: "utf8" });
  expect(files).toContain(join("czlonek", "buddy", "index.html"));
  expect(files.filter((f) => f.includes("buddy-test"))).toEqual([]);

  // Compare file names, not contents: a failure should not print the bundles.
  const containing = (pattern: RegExp) => files.filter((f) => /\.(js|html|txt)$/.test(f) && pattern.test(readFileSync(join("out", f), "utf8")));
  expect(containing(/jvilvxdypgcgpjlybfcq\.supabase\.co/)).not.toEqual([]);
  expect(containing(/buddy-test|buddy-demo|buddy-rozmowa|demo-anna|demo-owner|Ekran testowy|127\.0\.0\.1:8787/)).toEqual([]);
});

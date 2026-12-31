import type { NextConfig } from "next";

const isPages = process.env.GITHUB_PAGES === "true";

// Local Buddy test screens. Without the flag, files named *.demo.tsx are not routes and nothing imports src/demo.
const buddyDemo = process.env.NEXT_PUBLIC_BUDDY_DEMO === "1";
const buddyDemoConfig: NextConfig = {
  pageExtensions: ["tsx", "ts", "jsx", "js", "demo.tsx"],
  // The demo export gets its own folder, so out/ (the one that is published) never holds it.
  ...(process.env.NODE_ENV === "production" && { distDir: "out-buddy" }),
};
// The panel's own screens run unchanged on test data: only these two modules are swapped.
const buddyDemoAliases = {
  "@/lib/supabase": "./src/demo/supabase.ts",
  "@/components/nawigacja": "./src/demo/nawigacja.ts",
};

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  basePath: isPages ? "/panel-ceramika" : "",
  ...(buddyDemo && buddyDemoConfig),
  images: { unoptimized: true },
  turbopack: {
    ...(buddyDemo && { resolveAlias: buddyDemoAliases }),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

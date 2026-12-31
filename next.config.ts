import type { NextConfig } from "next";

const isPages = process.env.GITHUB_PAGES === "true";

// Local Buddy test screens (page.demo.tsx). Without the flag they are not routes at all.
const buddyDemo = process.env.NEXT_PUBLIC_BUDDY_DEMO === "1";
const buddyDemoConfig: NextConfig = {
  pageExtensions: ["tsx", "ts", "jsx", "js", "demo.tsx"],
  // The demo export gets its own folder, so out/ (the one that is published) never holds it.
  ...(process.env.NODE_ENV === "production" && { distDir: "out-buddy" }),
};

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  basePath: isPages ? "/panel-ceramika" : "",
  // Always defined, so the compiler drops the demo branches from the normal build.
  env: { NEXT_PUBLIC_BUDDY_DEMO: buddyDemo ? "1" : "" },
  ...(buddyDemo && buddyDemoConfig),
  images: { unoptimized: true },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

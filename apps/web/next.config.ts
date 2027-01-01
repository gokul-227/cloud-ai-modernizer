import type { NextConfig } from "next";

// Static export: the web app is a client-rendered SPA served from a CDN (architecture review 12.2).
// It talks to the API at NEXT_PUBLIC_API_URL; no Node server runs in production.
const nextConfig: NextConfig = {
  output: "export",
  env: { NEXT_PUBLIC_BUILD_YEAR: String(new Date().getUTCFullYear()) },
  trailingSlash: true,
  images: { unoptimized: true },
  // The optional webpack exporter needs the same Tailwind pass as Turbopack.
  webpack(config) {
    config.module.rules.unshift({
      test: /globals\.css$/,
      enforce: "pre",
      use: ["@tailwindcss/turbopack"],
    });
    return config;
  },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
};

export default nextConfig;

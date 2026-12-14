import type { NextConfig } from "next";

// Every page depends on the request (auth cookies) or on live market data, so
// Cache Components / partial prerendering are not enabled. Market data reads
// opt into request-time rendering explicitly via `connection()`.
const nextConfig: NextConfig = {
  poweredByHeader: false,
  experimental: {
    // Collection photo uploads (max 4 MB, checked in the action). Vercel caps request bodies at 4.5 MB.
    serverActions: { bodySizeLimit: "4.5mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;

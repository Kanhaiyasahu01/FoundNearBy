import type { NextConfig } from "next";

/**
 * Path aliases kept as config redirects (not redirect-only `page.tsx` files).
 * A page that only calls `redirect()` fails Cache Components' dev "instant"
 * validation during prerender (`NEXT_REDIRECT` looks like a render error).
 * Sources are exact paths, so `/actions/[id]` and `/audit/[id]` are untouched.
 */
const PATH_ALIASES: readonly (readonly [string, string])[] = [
  ["/actions", "/tools/actions"],
  ["/posts", "/tools/posts"],
  ["/media", "/tools/photos"],
  ["/audit", "/tools/audit"],
  ["/business", "/tools/business"],
  ["/businesses", "/tools/businesses"],
  ["/account/templates", "/tools/templates"],
  // Connect is a focused flow (no app tabs); Home still links `/tools/connect`.
  ["/tools/connect", "/connect-google"],
];

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  // Job wake-ups use BullMQ/ioredis (native-style dynamic requires); keep them out of the server bundle.
  serverExternalPackages: ["bullmq", "ioredis"],
  partialPrefetching: true,
  async redirects() {
    return PATH_ALIASES.map(([source, destination]) => ({
      source,
      destination,
      // Temporary: the Tools layout may still change; avoid sticky browser caches.
      permanent: false,
    }));
  },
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

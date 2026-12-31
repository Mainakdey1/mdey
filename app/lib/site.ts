// Canonical site origin used for canonical URLs, Open Graph, sitemap and
// robots. Set NEXT_PUBLIC_SITE_URL in the deployment environment (e.g.
// https://example.com); falls back to localhost for local development.
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"
).replace(/\/+$/, "");

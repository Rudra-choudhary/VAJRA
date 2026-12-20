import type { VercelConfig } from "@vercel/config/v1";
const api = process.env.VAJRA_API_ORIGIN;
if (api && !/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(api))
  throw Error("Use the Render HTTPS origin with no trailing slash");
export const config: VercelConfig = {
  framework: "vite",
  installCommand: "npm ci --include=dev --ignore-scripts",
  buildCommand: "npm run build && npm run build --workspace @vajra/web",
  outputDirectory: "apps/web/dist",
  headers: [
    {
      source: "/(.*)",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "no-referrer" },
        {
          key: "Content-Security-Policy",
          value:
            "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'",
        },
      ],
    },
  ],
  rewrites: [
    ...(api
      ? [{ source: "/api/:path*", destination: api + "/api/:path*" }]
      : []),
    { source: "/privacy", destination: "/index.html" },
    { source: "/terms", destination: "/index.html" },
  ],
};

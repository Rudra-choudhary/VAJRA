// Keep the public endpoint closed during the first deployment, while the
// assigned URLs are being registered with the identity providers.
import { createServer } from "node:http";
const required = [
  "VAJRA_ORIGIN", "MONGODB_URI",
  "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET",
  "GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET",
];
const missing = required.filter((key) => !process.env[key]?.trim());
if (!missing.length) {
  process.env.NODE_ENV = "production";
  process.env.HOST = "0.0.0.0";
  await import("../../apps/server/src/index.ts");
} else {
  console.warn("Workspace disabled. Missing configuration:", missing.join(", "));
  createServer((req, res) => {
    const live = req.method === "GET" && req.url === "/live";
    res.writeHead(live ? 200 : 503, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify({ status: live ? "alive" : "unavailable" }));
  }).listen(Number(process.env.PORT || 3000), "0.0.0.0");
}

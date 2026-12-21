import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import type { WatchEntry } from "@vajra/contracts";
import type { Scope } from "../workspaces.js";
import { AnalysisRequestSchema, NpmNameSchema } from "@vajra/contracts";
import { sendError } from "../errors.js";

async function latestRelease(name: string) {
  const response = await fetch(
    `https://registry.npmjs.org/${encodeURIComponent(name)}/latest`,
    {
      headers: { accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(12_000),
    },
  );
  if (!response.ok) {
    throw new Error(`Registry returned HTTP ${response.status}`);
  }
  const latest = (await response.json()) as { version?: unknown };
  if (typeof latest.version !== "string") {
    throw new Error("Registry latest metadata has no version");
  }

  return { version: latest.version };
}

/** Registers package watchlist and release-monitoring routes. */
export function registerWatchlistRoutes(
  app: FastifyInstance,
  scope: Scope,
): void {
  /** List all watched npm packages. */
  app.get("/api/watchlist", async (req) => ({
    items: await scope(req).storage.listWatch(),
  }));

  /** Add a package to the watchlist (idempotent by package name). */
  app.post<{ Body: { name?: unknown } }>(
    "/api/watchlist",
    async (req, reply) => {
      const name = typeof req.body?.name === "string" ? req.body.name : "";
      const { storage } = scope(req);
      if (!NpmNameSchema.safeParse(name).success) {
        return sendError(
          reply,
          400,
          "INVALID_REQUEST",
          "package name is required",
        );
      }
      const entries = await storage.listWatch();
      const existing = entries.find((w) => w.name === name);
      if (existing) {
        reply.code(200);
        return existing;
      }
      if (entries.length >= 25)
        return sendError(reply, 429, "LIMIT", "Watchlist is full");
      const entry: WatchEntry = {
        id: randomUUID(),
        name,
        lastCheckedAt: null,
        lastVersion: null,
        lastDigest: null,
        lastAnalysisId: null,
        lastError: null,
      };
      await storage.upsertWatch(entry);
      reply.code(201);
      return entry;
    },
  );

  /** Remove a package from the watchlist by ID. */
  app.delete<{ Params: { id: string } }>(
    "/api/watchlist/:id",
    async (req, reply) => {
      await scope(req).storage.deleteWatch(req.params.id);
      reply.code(204);
      return null;
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/watchlist/:id/analyze",
    { config: { rateLimit: { max: 10, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const { storage, jobManager } = scope(req);
      const entry = await storage.getWatch(req.params.id);
      if (!entry)
        return sendError(reply, 404, "NOT_FOUND", "Watched package not found");
      const latest = await latestRelease(entry.name).catch(() => null);
      if (!latest)
        return sendError(
          reply,
          502,
          "REGISTRY_ERROR",
          "Could not resolve the latest npm release. Check the package name and retry.",
        );
      const request = AnalysisRequestSchema.safeParse({
        artifact: { kind: "npm", name: entry.name, version: latest.version },
        source: { kind: "auto" },
      });
      if (!request.success)
        return sendError(
          reply,
          502,
          "REGISTRY_ERROR",
          "Invalid release version from npm",
        );
      const job = await jobManager.submit(request.data);
      return reply.code(202).send(job);
    },
  );

  /** Check npm registry for new releases across all watched packages. */
  app.post(
    "/api/monitor/once",
    { config: { rateLimit: { max: 2, timeWindow: "1 minute" } } },
    async (req) => {
      const { storage, jobManager } = scope(req);
      const outcomes: Array<{
        name: string;
        status: string;
        version?: string;
        error?: string;
      }> = [];

      for (const entry of await storage.listWatch()) {
        try {
          const latest = await latestRelease(entry.name);
          if (latest.version === entry.lastVersion) {
            await storage.upsertWatch({
              ...entry,
              lastCheckedAt: new Date().toISOString(),
              lastError: null,
            });
            outcomes.push({
              name: entry.name,
              status: "unchanged",
              version: latest.version,
            });
            continue;
          }
          await jobManager.submit(
            AnalysisRequestSchema.parse({
              artifact: {
                kind: "npm",
                name: entry.name,
                version: latest.version,
              },
              source: { kind: "auto" },
            }),
          );
          await storage.upsertWatch({
            ...entry,
            lastCheckedAt: new Date().toISOString(),
            lastError: null,
          });
          outcomes.push({
            name: entry.name,
            status: "queued",
            version: latest.version,
          });
        } catch (error) {
          const message =
            error instanceof Error ? error.message : "Monitor check failed";
          await storage.upsertWatch({
            ...entry,
            lastCheckedAt: new Date().toISOString(),
            lastError: { code: "MONITOR_ERROR", message, retryable: true },
          });
          outcomes.push({ name: entry.name, status: "failed", error: message });
        }
      }
      return { items: outcomes };
    },
  );
}

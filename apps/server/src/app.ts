import { rm } from "node:fs/promises";
import Fastify from "fastify";
import multipart from "@fastify/multipart";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import { MongoClient } from "mongodb";
import { mkdirSync } from "node:fs";
import { authentication } from "./auth.js";
import { workspaces } from "./workspaces.js";
import { initialize } from "./mongo.js";
import { loadConfig } from "./config.js";
import { registerUploadRoutes } from "./routes/uploads.js";
import { registerAnalysisRoutes } from "./routes/analyses.js";
import { registerWatchlistRoutes } from "./routes/watchlist.js";
export async function createApp(
  env: NodeJS.ProcessEnv = process.env,
  http = fetch,
) {
  const config = loadConfig(env);
  const local =
    env.NODE_ENV !== "production" &&
    !env.VAJRA_ORIGIN &&
    ["127.0.0.1", "::1"].includes(config.host);
  if (!local && !env.MONGODB_URI)
    throw Error("Hosted VAJRA requires MONGODB_URI");
  const app = Fastify({
    logger: env.NODE_ENV !== "test",
    logController: new Fastify.LogController({ disableRequestLogging: true }),
    requestTimeout: 60000,
  });
  await app.register(cookie);
  await app.register(multipart, {
    limits: { fileSize: 25 * 1024 * 1024, files: 1, parts: 3 },
  });
  let identity: (req: import("fastify").FastifyRequest) => string = () => "";
  await app.register(rateLimit, {
    max: 180,
    timeWindow: "1 minute",
    keyGenerator: (req) => identity(req) || req.ip,
  });
  const auth = authentication(app, env, local, http);
  identity = auth.identity;
  app.setErrorHandler((err: Error & { statusCode?: number }, req, reply) => {
    const code =
      err.statusCode && err.statusCode >= 400 && err.statusCode < 600
        ? err.statusCode
        : 500;
    if (code >= 500)
      app.log.error(
        { route: req.routeOptions.url, status: code, requestId: req.id },
        "API operation failed",
      );
    reply.code(code).send({
      error: {
        code: "HTTP_" + code,
        message:
          code === 429
            ? "Too many requests. Try again shortly."
            : code === 413
              ? "Upload exceeds the size limit."
              : code >= 500
                ? "Service unavailable"
                : "Invalid request",
        retryable: code >= 500 || code === 429,
      },
    });
  });
  const client = env.MONGODB_URI
    ? new MongoClient(env.MONGODB_URI, {
        serverSelectionTimeoutMS: 5000,
        maxPoolSize: 10,
      })
    : undefined;
  const db = client?.db(env.VAJRA_MONGO_DB || "vajra");
  if (db && client) {
    try {
      await initialize(db);
    } catch (error) {
      await client.close();
      throw error;
    }
    app.addHook("onClose", async () => client.close());
  }
  mkdirSync(config.uploadDir, { recursive: true, mode: 0o700 });
  mkdirSync(config.workspaceDir, { recursive: true, mode: 0o700 });
  const scope = workspaces(app, config, identity, db);
  app.get("/api/health", { config: { rateLimit: false } }, async () => {
    await db?.command({ ping: 1 });
    return { status: "ok" };
  });
  if (!local && db) {
    app.post("/api/account/sign-out-all", async (req, reply) => {
      auth.revoke(identity(req));
      return auth.clear(reply).code(204).send();
    });
    app.delete<{ Body: { confirmation?: string } }>(
      "/api/account",
      async (req, reply) => {
        const owner = identity(req);
        const provider = owner.split("-")[0];
        if (req.body?.confirmation !== "DELETE " + provider)
          return reply
            .code(400)
            .send({ error: "Confirm the current provider" });
        const w = scope(req);
        if (w.active > 1 || w.jobManager.busy())
          return reply.code(409).send({ error: "Workspace busy" });
        // Block concurrent requests while this single-worker workspace is being erased.
        w.deleting = true;
        try {
          await rm(w.config.uploadDir, { recursive: true, force: true });
          await rm(w.config.workspaceDir, { recursive: true, force: true });
          for (const name of ["details", "watch", "jobs"])
            await db.collection(name).deleteMany({ owner });
          auth.revoke(owner);
          return auth.clear(reply).code(204).send();
        } finally {
          w.deleting = false;
        }
      },
    );
  }
  registerUploadRoutes(app, scope);
  registerAnalysisRoutes(app, scope);
  registerWatchlistRoutes(app, scope);
  return app;
}

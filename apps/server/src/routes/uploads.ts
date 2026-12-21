import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { createWriteStream, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Scope } from "../workspaces.js";
import { pipeline } from "node:stream/promises";
import { rm } from "node:fs/promises";
import { sendError } from "../errors.js";

function extractPurpose(fields: unknown): "package" | "source" | null {
  if (!fields || typeof fields !== "object") return null;
  const purposeField = (fields as Record<string, unknown>).purpose;
  if (!purposeField || typeof purposeField !== "object") return null;
  const value = (purposeField as Record<string, unknown>).value;
  return value === "package" || value === "source" ? value : null;
}

/** Registers archive upload routes. */
export function registerUploadRoutes(app: FastifyInstance, scope: Scope): void {
  /** Upload a package or source .tgz archive and receive an uploadId handle. */
  app.post(
    "/api/uploads",
    { config: { rateLimit: { max: 6, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const workspace = scope(req);
      const part = await req.file();
      if (!part) {
        return sendError(reply, 400, "BAD_REQUEST", "missing file");
      }

      const purpose = extractPurpose(part.fields);
      if (!purpose) {
        return sendError(
          reply,
          400,
          "INVALID_REQUEST",
          "purpose must be package or source",
        );
      }

      const id = randomUUID();
      const purposeDir = join(workspace.config.uploadDir, purpose);
      mkdirSync(purposeDir, { recursive: true });
      const filePath = join(purposeDir, id);

      try {
        await pipeline(
          part.file,
          createWriteStream(filePath, { flags: "wx", mode: 0o600 }),
        );
        if (part.file.truncated) {
          await rm(filePath, { force: true });
          return sendError(reply, 413, "LIMIT", "Archive exceeds upload limit");
        }
      } catch (error) {
        await rm(filePath, { force: true });
        throw error;
      }
      const sizeBytes = statSync(filePath).size;
      if (workspace.hosted) {
        setTimeout(
          () =>
            void rm(filePath, { force: true }).catch(() =>
              app.log.warn("Temporary upload cleanup failed"),
            ),
          3600000,
        ).unref();
      }
      reply.code(201);
      return { uploadId: id, filename: part.filename, sizeBytes };
    },
  );
}

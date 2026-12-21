import { randomUUID } from "node:crypto";
import { statSync } from "node:fs";
import { join } from "node:path";
import type { FastifyBaseLogger } from "fastify";
import { analyze, createOllamaClient } from "@vajra/engine";
import { IngestionError } from "@vajra/ingestion";
import type {
  IngestionAdapter,
  AnalysisJob,
  AnalysisRequest,
} from "@vajra/contracts";
import type { Store } from "./mongo.js";
import type { ServerConfig } from "./config.js";
import { toApiError } from "./errors.js";

let queue: Promise<void> = Promise.resolve();
export interface JobManager {
  submit(request: AnalysisRequest): Promise<AnalysisJob>;
  get(id: string): Promise<AnalysisJob | null>;
  recoverInterrupted(): Promise<void>;
  busy(): boolean;
}

/**
 * Creates a sequential in-process analysis job queue with a shared concurrency limit.
 */
export function createJobManager(deps: {
  config: ServerConfig;
  storage: Store;
  ingestion: IngestionAdapter;
  logger: FastifyBaseLogger;
}): JobManager {
  const { config, storage, ingestion, logger } = deps;
  const jobs = new Map<string, AnalysisJob>();

  function enqueue(fn: () => Promise<void>): void {
    queue = queue.then(fn).catch((err) => {
      logger.error("Unhandled error in background analysis queue");
    });
  }

  async function resolveUpload(
    uploadId: string,
    purpose: "package" | "source",
  ): Promise<string> {
    if (!/^[0-9a-f-]{36}$/i.test(uploadId)) {
      throw new IngestionError("UPLOAD_NOT_FOUND", "Invalid upload handle");
    }
    const uploadPath = join(config.uploadDir, purpose, uploadId);
    try {
      if (!statSync(uploadPath).isFile()) throw new Error("not a file");
    } catch {
      throw new IngestionError(
        "UPLOAD_NOT_FOUND",
        "Upload handle is missing or has the wrong purpose",
      );
    }
    return uploadPath;
  }

  async function runJob(id: string, request: AnalysisRequest): Promise<void> {
    const activeJob = jobs.get(id)!;
    activeJob.status = "running";
    activeJob.stage = "retrieving";
    await storage.saveJob(activeJob);

    try {
      const report = await analyze(
        request,
        {
          analysisId: id,
          allowCore: true,
          modelReview: "actionable",
          signal: AbortSignal.timeout(240000),
          ingestion,
          workspaceDir: join(config.workspaceDir, id),
          resolveUpload,
          saveFileDetail: async (aid, detail) => {
            await storage.saveFileDetail(aid, detail.file.id, detail);
          },
          ...(config.modelId.toLowerCase() !== "none"
            ? {
                model: createOllamaClient({
                  model: config.modelId,
                  baseUrl: config.ollamaUrl,
                }),
              }
            : {}),
        },
        async (stage) => {
          activeJob.stage = stage;
          await storage.saveJob(activeJob);
        },
      );

      await storage.saveReport(report);
      activeJob.report = report;
      activeJob.status =
        report.status === "completed" ? "completed" : "partial";
      activeJob.stage = "done";
      await storage.saveJob(activeJob);

      const watched = (await storage.listWatch()).find(
        (entry) => entry.name === report.artifact.name,
      );
      if (watched) {
        await storage.upsertWatch({
          ...watched,
          lastCheckedAt: report.createdAt,
          lastVersion: report.artifact.version ?? null,
          lastDigest: report.artifact.sha256,
          lastAnalysisId: report.id,
          lastError: null,
        });
      }
    } catch (err: unknown) {
      delete activeJob.report;
      activeJob.status = "failed";
      activeJob.error = toApiError(err);
      await storage.saveJob(activeJob);
    }
  }

  return {
    busy() {
      return jobs.size > 0;
    },
    async submit(request) {
      if (jobs.size >= 5)
        throw Object.assign(Error("Review queue is full"), { statusCode: 429 });
      const id = randomUUID();
      const job: AnalysisJob = { id, status: "queued", stage: "queued" };
      jobs.set(id, job);
      try {
        await storage.saveJob(job);
      } catch (e) {
        jobs.delete(id);
        throw e;
      }
      // The worker can advance the mutable job before the HTTP handler resumes.
      const receipt = { ...job };
      enqueue(() =>
        runJob(id, request).finally(() => {
          jobs.delete(id);
        }),
      );
      return receipt;
    },

    async get(id) {
      const job = jobs.get(id) ?? storage.getJob(id);

      return job;
    },

    async recoverInterrupted() {
      for (const j of (await storage.listJobs(1000, null)).items) {
        if (j.status === "running" || j.status === "queued") {
          j.status = "failed";
          j.error = {
            code: "INTERRUPTED",
            message: "server restarted",
            retryable: true,
          };
          await storage.saveJob(j);
        }
      }
    },
  };
}

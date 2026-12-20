import { analyze, createOllamaClient } from "@vajra/engine";
import { createIngestionAdapter, fetchNpmArtifact } from "@vajra/ingestion";
import type { AnalysisReport } from "@vajra/contracts";
import { randomUUID } from "node:crypto";
export interface Release {
  name: string;
  version: string;
  integrity: string;
}
export const clean = (s: string) =>
  s.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, " ");
export async function scan(
  release: Release,
  workspaceDir: string,
  mode: "auto" | "core" | "required" = "auto",
) {
  const { name, version, integrity } = release;
  const model = process.env.VAJRA_MODEL || "gemma4:e4b";
  const ingestion = createIngestionAdapter();
  ingestion.fetchNpmArtifact = (input, context) =>
    fetchNpmArtifact(input, context, { expectedIntegrity: integrity });

  return analyze(
    { artifact: { kind: "npm", name, version }, source: { kind: "auto" } },
    {
      analysisId: randomUUID(),
      workspaceDir,
      ingestion,
      resolveUpload: async () => {
        throw Error("Uploads unavailable");
      },
      saveFileDetail: async () => {},
      modelReview: "actionable",
      allowCore: mode !== "required",
      ...(mode === "core"
        ? {}
        : {
            model: createOllamaClient({
              model,
              timeoutMs: 120000,
              baseUrl: process.env.VAJRA_OLLAMA_URL || "http://127.0.0.1:11434",
            }),
          }),
      signal: AbortSignal.timeout(240000),
      modelTimeoutMs: 125000,
    },
  );
}
export function verdict(r: AnalysisReport) {
  if (
    r.findings.some(
      (f) => f.severity === "high" || f.classification === "suspicious_change",
    )
  )
    return 1;
  if (
    r.status !== "completed" ||
    (r.model.status !== "used" && !r.model.core) ||
    r.coverage.skippedFiles ||
    r.source.confidence === "low"
  )
    return 2;
  return 0;
}

// Only the synthetic, version-controlled fixtures are sent to local Ollama.
import { analyze, createOllamaClient } from "@vajra/engine";
import { createIngestionAdapter } from "@vajra/ingestion";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import assert from "node:assert/strict";
const root = await mkdtemp(join(tmpdir(), "vajra-eval-"));
const cases = [
  "clean-math",
  "tampered-lifecycle-hook",
  "tampered-added-telemetry",
  "tampered-env-network",
  "clean-text",
];
const models = process.argv.slice(2);
const baseline = new Map();
try {
  for (const model of ["none", ...models]) {
    for (const name of cases) {
      const start = performance.now();
      const report = await analyze(
        {
          artifact: { kind: "upload", uploadId: "package" },
          source: { kind: "upload", uploadId: "source" },
        },
        {
          analysisId: "eval-" + name,
          workspaceDir: join(root, name),
          ingestion: createIngestionAdapter(),
          resolveUpload: async (id) =>
            resolve("test-fixtures/package-analysis", name, id + ".tgz"),
          saveFileDetail: async () => {},
          allowCore: true,
          modelReview: "actionable",
          ...(model === "none" ? {} : { model: createOllamaClient({ model }) }),
        },
      );
      const rules = report.findings.map(
        ({ ruleId, classification, severity, evidence }) => ({
          ruleId,
          classification,
          severity,
          evidence,
        }),
      );
      if (model === "none") {
        baseline.set(name, rules);
        assert.equal(
          rules.some((f) => f.classification === "suspicious_change"),
          name.startsWith("tampered"),
        );
      } else assert.deepEqual(rules, baseline.get(name));
      const assessed = report.findings.filter(
        (f) => f.origin === "combined",
      ).length;
      const actionable = report.findings.filter(
        (f) =>
          f.severity !== "info" || f.classification === "suspicious_change",
      ).length;
      console.log(
        JSON.stringify({
          model,
          name,
          seconds: +((performance.now() - start) / 1000).toFixed(2),
          status: report.model.status,
          assessed,
          actionable,
          reason: report.model.reason,
          summary: report.model.summary,
        }),
      );
      if (
        model !== "none" &&
        (report.model.status !== "used" || assessed !== actionable)
      )
        process.exitCode = 1;
    }
  }
} finally {
  await rm(root, { recursive: true, force: true });
}

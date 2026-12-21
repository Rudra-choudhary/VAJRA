import { it, expect, vi } from "vitest";
import { AnalysisReportSchema } from "@vajra/contracts";
import { readFileSync } from "node:fs";
import { explainSaved } from "./explain.js";
const report = AnalysisReportSchema.parse(
  JSON.parse(
    readFileSync("packages/contracts/fixtures/suspicious.json", "utf8"),
  ).job.report,
);
it("explains Core results without an Ollama call", async () => {
  const request = vi.fn();
  expect((await explainSaved(report, "none", request)).join(" ")).toContain(
    "Suspicious changes detected",
  );
  expect(request).not.toHaveBeenCalled();
});
it("preserves the warning on missing or invalid models", async () => {
  const request = vi
    .fn()
    .mockRejectedValueOnce(Error("offline"))
    .mockResolvedValueOnce(
      Response.json({ message: { content: '{"summary":"safe to install"}' } }),
    );
  for (let i = 0; i < 2; i++) {
    const lines = await explainSaved(report, "test", request);
    expect(lines[0]).toContain("Suspicious changes detected");
    expect(lines.at(-1)).toContain("Core only");
  }
});
it("limits the Ollama request to a local aggregate explanation", async () => {
  const response = Response.json({
    message: { content: '{"assessments":[],"summary":"Check the new file."}' },
  });
  const request = vi.fn(
    async (_url: RequestInfo | URL, _init?: RequestInit) => response,
  );
  const text = await explainSaved(report, "test", request);
  expect(text.at(-1)).toBe("Check the new file.");
  expect(String(request.mock.calls[0]![0])).toBe(
    "http://127.0.0.1:11434/api/chat",
  );
  expect(String(request.mock.calls[0]![1]?.body)).not.toContain(
    report.artifact.name!,
  );
});
import { selectModel } from "../terminal/doctor.js";
it("uses an installed model only and honors an explicit choice", () => {
  const both = ["gemma4:e4b", "qwen3.5:latest"];
  expect(selectModel(both)).toBe("qwen3.5:latest");
  expect(selectModel(both, "gemma4:e4b")).toBe("gemma4:e4b");
  expect(selectModel(both, "missing")).toBeNull();
  expect(selectModel(both, "none")).toBeNull();
  expect(selectModel(["gemma4:e4b"])).toBe("gemma4:e4b");
  expect(selectModel([])).toBeNull();
});

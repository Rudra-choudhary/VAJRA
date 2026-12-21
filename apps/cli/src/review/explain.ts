import {
  explanationPrompt,
  readExplanation,
  reviewFacts,
  type AnalysisReport,
} from "@vajra/contracts";
import { ModelOutputSchema, createOllamaClient } from "@vajra/engine";
import { clean } from "./scan.js";

export async function explainSaved(
  report: AnalysisReport,
  model: string,
  request: typeof fetch = fetch,
) {
  const facts = reviewFacts(report);
  const assessment = facts.suspicious
    ? "Suspicious changes detected"
    : facts.incomplete
      ? "Comparison incomplete"
      : "No suspicious changes detected";
  const lines = [
    clean(
      (report.artifact.name ?? "Archive") +
        "@" +
        (report.artifact.version ?? "unknown"),
    ) +
      " • " +
      assessment,
    "Core • " +
      facts.comparedFiles +
      "/" +
      facts.totalFiles +
      " files compared. " +
      facts.suspicious +
      " flagged changes. " +
      (facts.incomplete
        ? "Some checks were incomplete."
        : "This is not a safety guarantee."),
  ];
  const fallback = facts.suspicious
    ? "Inspect flagged code before installation."
    : facts.incomplete
      ? "Check skipped files and source identity."
      : "Verify the intended package and version.";
  lines.push(fallback);
  if (model === "none") return lines;
  try {
    const client = createOllamaClient({
      model,
      fetch: request,
      timeoutMs: 60000,
    });
    const result = await client.complete({
      system:
        "Return JSON with assessments set to [] and summary containing your explanation. The user provides counts only.",
      prompt: explanationPrompt(report),
      signal: AbortSignal.timeout(60000),
    });
    const parsed = ModelOutputSchema.parse(result);
    if (parsed.assessments.length) throw Error();
    const summary = readExplanation(parsed.summary);
    if (!summary) throw Error();
    lines.push("AI explanation • " + clean(model) + " • unverified", summary);
  } catch {
    lines.push(
      "AI unavailable or invalid response. Showing Core only. Run vajra doctor.",
    );
  }
  return lines;
}

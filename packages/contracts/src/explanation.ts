import type { AnalysisReport } from "./index.js";

// Never interpolate free text, paths, code, package names, or previous model output.
const signals = new Map([
  [
    "packaging_files",
    "source files omitted by the package.json files list, a common packaging choice",
  ],
  ["lifecycle_change", "changed installation script"],
  ["published_executable", "executable only in published release"],
  ["introduced_network", "new network call"],
  ["introduced_sensitive", "new sensitive data access"],
  ["introduced_execute", "new execution behavior"],
  ["source_unresolved", "source not verified"],
  ["invalid_manifest", "invalid package metadata"],
  ["declared_build_output", "unverified build output"],
  ["inspection_incomplete", "inspection incomplete"],
  ["source_omission", "source file omitted"],
]);

export function reviewFacts(report: AnalysisReport) {
  const groups = new Map<string, number>();
  for (const f of report.findings) {
    const key = [
      f.severity,
      f.classification,
      signals.get(f.ruleId) ?? "other",
    ].join(" / ");
    groups.set(key, (groups.get(key) ?? 0) + 1);
  }
  const { comparedFiles, totalFiles, skippedFiles } = report.coverage;
  const suspicious = report.findings.filter(
    (f) => f.classification === "suspicious_change" || f.severity === "high",
  ).length;
  const incomplete =
    report.status !== "completed" ||
    skippedFiles > 0 ||
    !comparedFiles ||
    report.source.method === "unresolved" ||
    report.source.confidence === "low" ||
    report.findings.some((f) => f.classification === "unresolved");
  return {
    suspicious,
    incomplete,
    comparedFiles,
    totalFiles,
    skippedFiles,
    sourceConfidence: report.source.confidence,
    signals: Object.fromEntries(groups),
  };
}
export function explanationPrompt(report: AnalysisReport) {
  return (
    "Explain this npm package comparison to a developer in two short plain English sentences. Explain the most important signal and suggest one manual check. Counts refer to changes, not proof of intent. A sourceConfidence value describes the source revision match only. Never infer its cause. Packaging omissions are informational. Do not infer that omitted files are documentation, or that a change was intentional. Mention incomplete coverage when present. Never recommend installation, certify safety, invent facts, provide commands or links.\n" +
    JSON.stringify(reviewFacts(report))
  );
}
export function readExplanation(value: unknown) {
  if (typeof value !== "string") return null;
  const text = value.trim().replace(/\s+/g, " ");
  if (
    !text ||
    text.length > 900 ||
    /[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]|https?:\/\/|\b(?:safe to (?:use|install)|guaranteed safe|malware.free|npm (?:i|install)|npx|curl|sudo)\b/i.test(
      text,
    )
  )
    return null;
  return text;
}

import {
  AnalysisReportSchema,
  type AnalysisReport,
  type Finding,
} from "@vajra/contracts";
import { clean, verdict } from "../review/scan.js";
export type Result = AnalysisReport | { release: string; error: string };
export function decode(raw: unknown): Result[] {
  const rows = Array.isArray(raw) ? raw : [raw];
  if (!rows.length) throw Error("Empty report");
  return rows.map((row) => {
    if (
      row &&
      typeof row.release === "string" &&
      typeof row.error === "string" &&
      Object.keys(row).length === 2
    )
      return { release: row.release, error: row.error };
    const parsed = AnalysisReportSchema.safeParse(row);
    if (!parsed.success)
      throw Error("Expected a Vajra report or scan --json array.");
    return parsed.data;
  });
}
const blocks = (f: Finding) =>
  f.severity === "high" || f.classification === "suspicious_change";
const incomplete = (r: Result) =>
  "error" in r ||
  r.status !== "completed" ||
  (r.model.status !== "used" && !r.model.core) ||
  !!r.coverage.skippedFiles ||
  r.source.confidence === "low";
export function status(rows: Result[]) {
  return rows.some(incomplete)
    ? 2
    : rows.some((r) => "findings" in r && verdict(r) === 1)
      ? 1
      : 0;
}
function wrap(value: string, width: number, prefix = "  ") {
  const lines: string[] = [];
  let line = "";
  for (let word of clean(value).trim().split(/\s+/)) {
    if (line && line.length + 1 + word.length > width - prefix.length) {
      lines.push(prefix + line);
      line = "";
    }
    while (word.length > width - prefix.length) {
      lines.push(prefix + word.slice(0, width - prefix.length));
      word = word.slice(width - prefix.length);
    }
    line += (line ? " " : "") + word;
  }
  if (line) lines.push(prefix + line);
  return lines.join("\n");
}
export function render(
  rows: Result[],
  mode: "scan" | "install" | "saved",
  all = false,
  width = process.stdout.columns || 90,
  color = Boolean(
    process.stdout.isTTY &&
    process.env.TERM !== "dumb" &&
    !("NO_COLOR" in process.env),
  ),
) {
  width = Math.max(36, Math.min(width, 96));
  const lines: string[] = [];
  const say = (v: string, prefix = "  ", tone = "") => {
    const text = wrap(v, width, prefix);
    lines.push(color && tone ? "\x1b[" + tone + "m" + text + "\x1b[0m" : text);
  };
  const red = "1;31",
    green = "1;32",
    yellow = "1;33",
    cyan = "1;36";
  const advisory = (r: AnalysisReport) =>
    r.findings.some((f) => f.severity !== "info" && !blocks(f));
  const warnings = rows.some((r) => "findings" in r && advisory(r));
  const blocked = rows.filter(
    (r) => "findings" in r && r.findings.some(blocks),
  ).length;
  const partial = rows.filter(incomplete).length;
  const modelDown = rows.some(
    (r) => "model" in r && r.model.status !== "used" && !r.model.core,
  );
  if (mode === "saved") say("SAVED REVIEW • No live checks ran", "", "2");
  if (blocked) {
    say("✗  Vajra found suspicious changes.", "", red);
    say(
      mode === "install"
        ? "BLOCKED • Installation stopped. Project files unchanged."
        : "Review the flagged code before installing.",
      "",
      red,
    );
    if (partial) say("Some checks also failed to finish.", "", yellow);
  } else if (partial) {
    say("!  INCOMPLETE • Vajra could not finish all checks.", "", yellow);
    say(
      mode === "install"
        ? "Installation stopped. Project files unchanged."
        : "Resolve the missing checks before relying on this scan.",
      "",
    );
  } else if (warnings) {
    say("!  Vajra found changes worth reviewing.", "", yellow);
    say(
      "These findings do not block installation under the current policy.",
      "",
    );
  } else {
    say("✓  Vajra found no issues.", "", green);
    say(
      rows.length === 1
        ? "The package could still be harmful."
        : "These packages could still be harmful.",
      "",
    );
  }
  lines.push("─".repeat(Math.min(width, 54)));
  say(
    rows.length +
      (rows.length === 1 ? " release  |  " : " releases  |  ") +
      blocked +
      " flagged  |  " +
      partial +
      " incomplete",
    "",
  );
  if (mode === "install" && !blocked && !partial)
    say("Staging packages before reviewing build hooks.", "");
  if (modelDown)
    say("Next • Run vajra doctor to check Ollama and the selected model.", "");
  else if (partial)
    say("Next • Check the missing evidence below and retry the scan.", "");

  const rank = (r: Result) =>
    "error" in r
      ? 1
      : verdict(r) === 1
        ? 0
        : incomplete(r)
          ? 1
          : advisory(r)
            ? 2
            : 3;
  const notes = new Set<string>();
  for (const r of [...rows].sort((a, b) => rank(a) - rank(b))) {
    lines.push("");
    if ("error" in r) {
      say("INCOMPLETE   " + r.release, "", yellow);
      say(r.error);
      continue;
    }
    const label =
      verdict(r) === 1
        ? "FLAGGED"
        : incomplete(r)
          ? "INCOMPLETE"
          : advisory(r)
            ? "REVIEW"
            : "NO ISSUES";
    say(
      label +
        "   " +
        (r.artifact.name ?? "Archive") +
        "@" +
        (r.artifact.version ?? "unknown"),
      "",
      label === "FLAGGED" ? red : label === "NO ISSUES" ? green : yellow,
    );
    const { comparedFiles, totalFiles } = r.coverage;
    const findings = r.findings.filter(
      (f) => all || blocks(f) || f.severity !== "info",
    );
    say(
      comparedFiles +
        "/" +
        totalFiles +
        " files compared • " +
        (r.findings.length - findings.length) +
        " informational items grouped • " +
        (r.durationMs / 1000).toFixed(1) +
        "s",
    );
    const priority = (f: Finding) =>
      f.severity === "high"
        ? 0
        : blocks(f)
          ? 1
          : f.severity === "medium"
            ? 2
            : f.severity === "low"
              ? 3
              : 4;
    findings.sort((a, b) => priority(a) - priority(b));
    const visible = all ? findings : findings.slice(0, 5);
    for (const f of visible) {
      say(
        f.severity.toUpperCase() +
          " • " +
          f.title +
          " (" +
          f.confidence +
          " confidence)",
        "  ",
        blocks(f) ? red : f.severity === "info" ? cyan : yellow,
      );
      for (const ref of f.evidence) {
        const file = r.files.find((x) => x.id === ref.fileId);
        say(
          ref.side +
            " / " +
            (ref.side === "package" ? file?.packagePath : file?.sourcePath) +
            (ref.startLine ? ":" + ref.startLine : ""),
          "    ",
        );
        if (ref.excerpt)
          say(
            ref.excerpt.slice(0, 240) + (ref.excerpt.length > 240 ? "…" : ""),
            "    > ",
          );
      }
      say(
        f.explanation.replace(
          /Model interpretation \((\w+), not independently verified\):/g,
          (_, tag: string) =>
            "Model opinion • " + tag.replaceAll("_", " ") + " •",
        ),
        "    ",
      );
      if (all) for (const note of f.limitations) notes.add(note);
    }
    if (visible.length < findings.length)
      say(
        findings.length -
          visible.length +
          " more findings. Use --details for the full list.",
      );
    say(
      "Source • " +
        (r.source.repositoryUrl?.replace("https://github.com/", "") ??
          (r.source.method === "unresolved"
            ? "Unresolved"
            : "Source archive")) +
        " " +
        (r.source.commit?.slice(0, all ? 40 : 10) ?? "") +
        " • " +
        r.source.confidence +
        " confidence",
    );
    if (all) {
      say("Reviewed " + r.createdAt);
      for (const e of r.source.evidence) say(e);
    }
    const summary = r.model.summary;
    const concise = summary?.match(/^.*?[.!?](?:\s|$)/)?.[0] ?? summary;
    if (r.model.core)
      say(
        "Core mode • Rule checks only. " +
          (r.model.status === "failed" ? "AI review failed. " : "") +
          "No AI explanation.",
      );
    else
      say(
        "AI explanation (unverified) • " +
          (r.model.id ?? "unconfigured") +
          " • " +
          (all || !summary || !concise || summary === concise
            ? (summary ?? r.model.reason ?? r.model.status)
            : concise.trim() + "  [--details for full summary]"),
      );
    for (const reason of new Set(r.coverage.reasons))
      if (reason !== r.model.reason) say("Incomplete • " + reason);
    for (const note of r.source.limitations)
      if (!r.coverage.reasons.includes(note)) notes.add(note);
  }
  if (notes.size) {
    lines.push("");
    say("Source and review notes", "", cyan);
  }
  for (const note of notes)
    say(
      note ===
        "Publisher-provided gitHead is not a verified provenance attestation"
        ? "The publisher supplied the source commit. Its link to this release is unverified."
        : note,
    );

  return lines.join("\n");
}

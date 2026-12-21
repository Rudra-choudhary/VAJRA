import { createHash, randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  mkdir,
  readFile,
  writeFile,
  rename,
  rm,
  readdir,
} from "node:fs/promises";
import { AnalysisReportSchema, type AnalysisReport } from "@vajra/contracts";
import { clean, verdict, type Release, type scan } from "./scan.js";
import type { Result } from "../terminal/report.js";
const day = 86400000;
export const cacheDir = () => join(homedir(), ".vajra", "reviews-v1");
const configured = () => process.env.VAJRA_MODEL || "qwen3.5:latest";
export function key(r: Release, mode: string, model = configured()) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        "guard-1",
        r.name,
        r.version,
        r.integrity,
        mode,
        mode === "core" ? null : [model, process.env.VAJRA_OLLAMA_URL],
      ]),
    )
    .digest("hex");
}
export async function manage(args: string[]) {
  const dir = cacheDir();
  if (args.length !== 1 || !["clear", "status"].includes(args[0]!))
    throw Error("Usage: vajra cache clear|status");
  const files = (
    await readdir(dir).catch((e) => {
      if (e.code === "ENOENT") return [];
      throw e;
    })
  ).filter((f: string) => /^[a-f0-9]{64}\.json$/.test(f));
  if (args[0] === "clear")
    for (const file of files) await rm(join(dir, file), { force: true });
  console.log(
    files.length +
      (args[0] === "clear"
        ? " reviews removed."
        : " stored reviews. Entries expire after 24 hours."),
  );
  return 0;
}
function reusable(
  r: AnalysisReport,
  item: Release,
  mode: string,
  model: string,
) {
  const age = Date.now() - Date.parse(r.createdAt);
  return (
    age >= 0 &&
    age < day &&
    r.status === "completed" &&
    verdict(r) === 0 &&
    r.source.commit &&
    r.source.snapshotSha256 &&
    r.source.method === "release_git_head" &&
    r.artifact.name === item.name &&
    r.artifact.version === item.version &&
    r.request.artifact.kind === "npm" &&
    r.request.source.kind === "auto" &&
    r.request.artifact.name === item.name &&
    r.request.artifact.version === item.version &&
    r.rulesVersion === "1" &&
    r.toolVersion === "0.1.0" &&
    (mode === "core"
      ? r.model.status === "not_configured"
      : r.model.status === "used" && r.model.id === model)
  );
}
export async function reviewPlan(
  plan: Release[],
  stage: string,
  mode: "core" | "auto" | "required",
  review: typeof scan,
  fresh: boolean,
  dir = cacheDir(),
  model = configured(),
) {
  const rows: Result[] = new Array(plan.length);
  let next = 0,
    hits = 0;
  async function worker() {
    while (next < plan.length) {
      const i = next++,
        item = plan[i]!,
        label = item.name + "@" + item.version;
      const id = key(item, mode, model),
        file = join(dir, id + ".json");
      if (fresh) {
        await rm(file, { force: true });
      } else {
        try {
          const record = JSON.parse(await readFile(file, "utf8"));
          const r = AnalysisReportSchema.parse(record.report);
          if (record.key === id && reusable(r, item, mode, model)) {
            rows[i] = r;
            hits++;
            continue;
          }
        } catch {
          /* A missing or invalid entry always requires a new scan. */
        }
      }
      if (process.stderr.isTTY)
        console.error(
          "[" + (i + 1) + "/" + plan.length + "] Reviewing " + label,
        );
      try {
        const report = await review(item, stage, mode, model);
        rows[i] = report;
        if (reusable(report, item, mode, model)) {
          const temp = file + "." + randomUUID();
          try {
            await mkdir(dir, { recursive: true, mode: 0o700 });
            await writeFile(temp, JSON.stringify({ key: id, report }), {
              mode: 0o600,
              flag: "wx",
            });
            await rename(temp, file);
          } catch {
            await rm(temp, { force: true }).catch(() => {});
            console.error("Could not save review for " + label);
          }
        }
      } catch (e) {
        rows[i] = {
          release: label,
          error: clean(e instanceof Error ? e.message : "Review failed").slice(
            0,
            500,
          ),
        };
      }
    }
  }
  await Promise.all(
    Array.from(
      { length: Math.min(plan.length, mode === "core" ? 3 : 2) },
      worker,
    ),
  );
  return { rows, hits };
}

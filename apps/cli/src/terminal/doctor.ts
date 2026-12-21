import { npmCommand } from "../install/npm.js";
import { execFileSync } from "node:child_process";
import { clean } from "../review/scan.js";
export async function doctor() {
  console.log("VAJRA  /  Setup check");
  let ok = true;
  try {
    const [cmd, ...prefix] = npmCommand();
    console.log(
      "npm   " +
        execFileSync(cmd, [...prefix, "--version"], {
          encoding: "utf8",
          timeout: 5000,
        }).trim(),
    );
  } catch {
    ok = false;
    console.log("npm unavailable. Install Node and npm.");
  }
  const model = await installedModel();
  console.log(
    model
      ? "Ollama online • " + clean(model) + " installed."
      : "Core mode available • AI is optional. Run vajra setup for instructions.",
  );
  return ok ? 0 : 2;
}
export function selectModel(names: string[], requested?: string) {
  const preferred = requested?.trim();
  if (preferred === "none") return null;
  const choices = preferred ? [preferred] : ["qwen3.5:latest", "gemma4:e4b"];
  return (
    choices.find(
      (name) => names.includes(name) || names.includes(name + ":latest"),
    ) ?? null
  );
}
export async function installedModel(localOnly = false) {
  if (process.env.VAJRA_MODEL?.trim() === "none") return null;
  try {
    const url = new URL(
      localOnly
        ? "http://127.0.0.1:11434"
        : process.env.VAJRA_OLLAMA_URL || "http://127.0.0.1:11434",
    );
    if (
      url.pathname !== "/" ||
      url.search ||
      url.hash ||
      url.username ||
      url.password
    )
      throw Error();
    const response = await fetch(new URL("/api/tags", url), {
      signal: AbortSignal.timeout(5000),
      redirect: "error",
    });
    if (!response.ok) throw Error();
    const data = (await response.json()) as { models: { name: string }[] };
    return selectModel(
      data.models.map((m) => m.name),
      process.env.VAJRA_MODEL,
    );
  } catch {
    return null;
  }
}

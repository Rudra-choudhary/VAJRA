import { npmCommand } from "../install/npm.js";
import { execFileSync } from "node:child_process";
import { clean } from "../review/scan.js";
export async function doctor() {
  const model = process.env.VAJRA_MODEL || "gemma4:e4b";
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
  const ready = await available();
  console.log(
    ready
      ? "Ollama online • " + clean(model) + " installed."
      : "Core mode available • AI is optional. Run vajra setup for instructions.",
  );
  return ok ? 0 : 2;
}
export async function available() {
  const model = process.env.VAJRA_MODEL || "gemma4:e4b";
  if (model === "none") return false;
  try {
    const url = new URL(
      process.env.VAJRA_OLLAMA_URL || "http://127.0.0.1:11434",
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
    const found = data.models.some(
      (m) => m.name === model || m.name === model + ":latest",
    );
    return found;
  } catch {
    return false;
  }
}

import { explainSaved } from "../review/explain.js";
import { manage, reviewPlan } from "../review/cache.js";
import { scripts, runHooks } from "./scripts.js";
import { npmCommand } from "./npm.js";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import {
  mkdtemp,
  readFile,
  writeFile,
  rm,
  rename,
  lstat,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ExactVersionSchema, NpmNameSchema } from "@vajra/contracts";
import { decode, render, status as decision } from "../terminal/report.js";
import { doctor, installedModel } from "../terminal/doctor.js";
import { scan, type Release } from "../review/scan.js";
export { clean } from "../review/scan.js";

export function parse(args: string[], install: boolean) {
  const flags: string[] = [],
    specs: string[] = [];
  for (const arg of args) {
    if (
      install &&
      [
        "--ignore-scripts",
        "-D",
        "--save-dev",
        "-E",
        "--save-exact",
        "--save",
        "-S",
      ].includes(arg)
    ) {
      flags.push(arg);
      continue;
    }
    if (arg === "--fresh" || arg === "--core" || arg === "--require-ai") {
      flags.push(arg);
      continue;
    }
    if (arg === "--details" || (!install && arg === "--json")) {
      flags.push(arg);
      continue;
    }
    const split = arg.lastIndexOf("@");
    const name = split > 0 ? arg.slice(0, split) : arg;
    if (
      !NpmNameSchema.safeParse(name).success ||
      (split > 0 && !/^[~^]?[a-zA-Z0-9*][\w.*+-]*$/.test(arg.slice(split + 1)))
    )
      throw Error("Unsupported npm package or option: " + arg);
    specs.push(arg);
  }
  if (flags.includes("--details") && flags.includes("--json"))
    throw Error("Choose either --details or --json.");
  if (flags.includes("--core") && flags.includes("--require-ai"))
    throw Error("Choose --core or --require-ai.");
  return { flags, specs };
}
export function releases(lock: {
  lockfileVersion: number;
  packages: Record<
    string,
    {
      version?: string;
      name?: string;
      resolved?: string;
      integrity?: string;
      link?: boolean;
      inBundle?: boolean;
    }
  >;
}) {
  if (lock.lockfileVersion < 2 || !lock.packages)
    throw Error("Expected npm lockfile v2 or newer");
  const unique = new Map<string, Release>();
  for (const [path, p] of Object.entries(lock.packages)) {
    if (!path) continue;
    const name = path.split("node_modules/").at(-1)!;
    if (
      !path.startsWith("node_modules/") ||
      p.link ||
      p.inBundle ||
      !NpmNameSchema.safeParse(name).success ||
      (p.name && p.name !== name) ||
      !ExactVersionSchema.safeParse(p.version).success ||
      !p.resolved?.startsWith("https://registry.npmjs.org/") ||
      !p.integrity?.match(/^sha512-[A-Za-z0-9+/]{86}==$/)
    )
      throw Error("Unsupported or unpinned lock entry: " + path);
    const key = name + "@" + p.version;
    if (unique.has(key) && unique.get(key)!.integrity !== p.integrity)
      throw Error("Conflicting integrity for " + key);
    unique.set(key, { name, version: p.version!, integrity: p.integrity });
  }
  return [...unique.values()];
}
function npm(dir: string, args: string[]) {
  const [cmd, ...prefix] = npmCommand();
  execFileSync(
    cmd,
    [
      ...prefix,
      ...args,
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--registry=https://registry.npmjs.org/",
      "--workspaces=false",
      "--global=false",
    ],
    { cwd: dir, stdio: ["ignore", "ignore", "inherit"], timeout: 180000 },
  );
}
const read = (dir: string, file: string) => readFile(join(dir, file), "utf8");
const files = ["package.json", "package-lock.json", "node_modules"];
async function publish(
  dir: string,
  stage: string,
  original: (string | null)[],
) {
  for (const [i, file] of files.slice(0, 2).entries()) {
    if ((await optional(dir, file)) !== original[i])
      throw Error(file + " changed during review. Retry.");
  }
  const undo: Array<() => Promise<void>> = [];
  try {
    for (const file of files) {
      const live = join(dir, file),
        next = join(stage, file),
        backup = join(stage, "old-" + file);
      if (existsSync(live)) {
        await rename(live, backup);
        undo.unshift(() => rename(backup, live));
      }
      if (existsSync(next)) {
        await rename(next, live);
        undo.unshift(() => rename(live, next));
      }
    }
  } catch (error) {
    try {
      for (const restore of undo) await restore();
    } catch {
      throw Error("Restore interrupted. Recover backups in " + stage);
    }
    throw error;
  }
}
async function optional(dir: string, file: string) {
  try {
    return await read(dir, file);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}
export async function guard(command: string, args: string[], review = scan) {
  if (command === "cache") return manage(args);
  if (command === "scripts") return scripts(args);
  if (command === "setup") {
    console.log(
      "Core needs only npm and Node. For optional AI, install Ollama from https://ollama.com and run ollama pull qwen3.5:latest. Check with vajra doctor. Set VAJRA_MODEL to choose another installed model.",
    );
    return doctor();
  }
  if (command === "doctor") return doctor();
  if (command === "explain") {
    const paths = args.filter((arg) => arg !== "--core");
    if (paths.length !== 1)
      throw Error("Usage: vajra explain review.json [--core]");
    const rows = decode(JSON.parse(await readFile(paths[0]!, "utf8")));
    const report = rows[0];
    if (rows.length !== 1 || !report || !("model" in report))
      throw Error("Choose a single exported VAJRA report.");
    const model = args.includes("--core") ? null : await installedModel(true);
    if (
      !model &&
      !args.includes("--core") &&
      process.env.VAJRA_MODEL !== "none"
    )
      console.error("No supported local model available. Using Core.");
    console.log((await explainSaved(report, model ?? "none")).join("\n"));
    return decision(rows);
  }
  if (command === "report") {
    const paths = args.filter((a) => a !== "--details");
    if (paths.length !== 1)
      throw Error("Usage: vajra report review.json [--details]");
    const rows = decode(JSON.parse(await readFile(paths[0]!, "utf8")));
    console.log(render(rows, "saved", args.includes("--details")));
    return decision(rows);
  }
  if (command === "shell-init") {
    if (args.length === 1 && args[0] === "powershell") {
      console.log(`function global:npm {
  if ($args.Count -gt 0 -and $args[0] -in 'install','i') {
    $packages = @($args | Select-Object -Skip 1)
    & vajra.cmd install @packages
  } else { & npm.cmd @args }
}`);
      return 0;
    }
    if (args.length) throw Error("Usage: vajra shell-init [powershell]");
    console.log(
      'npm() { case "$1" in install|i) shift; command vajra install "$@" ;; *) command npm "$@" ;; esac; }',
    );
    return 0;
  }
  const install = command !== "scan",
    dir = process.cwd();
  const { flags, specs } = parse(args, install);
  const original = install
    ? await Promise.all(files.slice(0, 2).map((file) => optional(dir, file)))
    : [];
  const manifest = original[0] ?? '{"private":true}';
  if (install) {
    if (
      !original[0] ||
      JSON.parse(manifest).workspaces ||
      existsSync("npm-shrinkwrap.json") ||
      existsSync(".npmrc")
    )
      throw Error(
        "Run in a standalone npm project with package.json and no project .npmrc or shrinkwrap.",
      );
    for (const f of files)
      if (existsSync(f) && (await lstat(f)).isSymbolicLink())
        throw Error("Refusing symlink: " + f);
    if (!specs.length && !original[1])
      throw Error("Specify packages or provide a lockfile.");
  }
  const project = JSON.parse(manifest);
  for (const field of [
    "dependencies",
    "devDependencies",
    "optionalDependencies",
    "peerDependencies",
  ]) {
    for (const [name, spec] of Object.entries(project[field] ?? {})) {
      if (
        !NpmNameSchema.safeParse(name).success ||
        typeof spec !== "string" ||
        /[:/\\]|^\./.test(spec)
      )
        throw Error("Only public npm dependencies supported: " + name);
    }
  }
  if (project.overrides)
    throw Error("Projects with dependency overrides are unsupported.");
  if (original[1]) releases(JSON.parse(original[1]));
  const stage = await mkdtemp(join(install ? dir : tmpdir(), ".vajra-stage-"));
  let preserve = false;
  try {
    await writeFile(join(stage, "package.json"), manifest);
    if (original[1])
      await writeFile(join(stage, "package-lock.json"), original[1]);
    let lock: string;
    if (!install && !specs.length) {
      const existing = await optional(dir, "package-lock.json");
      if (!existing)
        throw Error(
          "No package-lock.json here. Try vajra scan is-number@7.0.0",
        );
      lock = existing;
    } else {
      npm(stage, [
        "install",
        "--package-lock-only",
        "--save",
        ...flags.filter(
          (f) =>
            ![
              "--fresh",
              "--core",
              "--require-ai",
              "--json",
              "--details",
            ].includes(f),
        ),
        ...specs,
      ]);
      lock = await read(stage, "package-lock.json");
    }
    const plan = releases(JSON.parse(lock));
    if (!plan.length) throw Error("No registry releases to scan.");
    const required = flags.includes("--require-ai");
    const ready = flags.includes("--core") ? null : await installedModel();
    if (required && !ready)
      throw Error("AI required but unavailable. Run vajra doctor.");
    const mode = required ? "required" : ready ? "auto" : "core";
    if (!ready && !flags.includes("--json"))
      console.error("Core mode • Running package checks without AI.");
    const { rows: reports, hits } = await reviewPlan(
      plan,
      stage,
      mode,
      review,
      flags.includes("--fresh"),
      undefined,
      ready ?? "none",
    );
    if (hits)
      console.error(
        hits +
          (hits === 1 ? " cached review • " : " cached reviews • ") +
          (plan.length - hits) +
          " scanned now. Use --fresh to recheck.",
      );
    const status = decision(reports);
    console.log(
      flags.includes("--json")
        ? JSON.stringify(reports, null, 2)
        : render(
            reports,
            install ? "install" : "scan",
            flags.includes("--details"),
          ),
    );
    if (!install || status) return status;
    // Verify the exact reviewed plan before npm consumes it.
    if ((await read(stage, "package-lock.json")) !== lock)
      throw Error("Lockfile changed during review");
    npm(stage, ["ci"]);
    if (!existsSync(join(stage, "node_modules")))
      throw Error("npm did not produce a dependency tree");
    if ((await read(stage, "package-lock.json")) !== lock)
      throw Error("Lockfile changed during installation");
    await runHooks(dir, stage, lock, flags.includes("--ignore-scripts"));
    preserve = true;
    await publish(dir, stage, original);
    preserve = false;
    console.log("Installed reviewed dependency tree.");
    return 0;
  } finally {
    if (!preserve) await rm(stage, { recursive: true, force: true });
    else console.error("Recovery directory: " + stage);
  }
}

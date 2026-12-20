import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import {
  readFile,
  writeFile,
  realpath,
  mkdir,
  rm,
  readdir,
} from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { clean } from "../review/scan.js";
import { build, supported } from "./sandbox.js";

type Entry = {
  name: string;
  version: string;
  integrity: string;
  hooks: Record<string, string>;
};
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
export const fingerprint = (entry: Entry) => hash(JSON.stringify(entry));
const label = (e: Entry) => e.name + "@" + e.version;
const store = (root: string) =>
  join(homedir(), ".vajra", "approvals", hash(root));
async function trusted(root: string) {
  const dir = store(root);
  if (!existsSync(dir)) return [];
  return Promise.all(
    (await readdir(dir))
      .filter((k) => /^[a-f0-9]{64}$/.test(k))
      .map(async (key) => {
        const entry: Entry = JSON.parse(await readFile(join(dir, key), "utf8"));
        if (fingerprint(entry) !== key) throw Error("Invalid trust record");
        return entry;
      }),
  );
}
async function save(root: string, e: Entry) {
  await mkdir(store(root), { recursive: true, mode: 0o700 });
  await writeFile(join(store(root), fingerprint(e)), JSON.stringify(e), {
    mode: 0o600,
  });
}
export async function discover(root: string, lock: string) {
  const entries = JSON.parse(lock).packages;
  const result = [];
  for (const path of Object.keys(entries)
    .filter(Boolean)
    .sort((a, b) => b.split("/").length - a.split("/").length)) {
    if (
      !/^(node_modules\/(?:@[\w-][\w.-]*\/)?[\w-][\w.-]*)(\/node_modules\/(?:@[\w-][\w.-]*\/)?[\w-][\w.-]*)*$/.test(
        path,
      )
    )
      throw Error("Invalid dependency path");
    const dir = join(root, path);
    if (!existsSync(dir)) continue;
    if ((await realpath(dir)) !== dir)
      throw Error("Unsupported dependency link");
    const manifest = JSON.parse(
      await readFile(join(dir, "package.json"), "utf8"),
    );
    const { version, integrity } = entries[path],
      name = path.split("node_modules/").at(-1)!;
    if (
      manifest.name !== name ||
      manifest.version !== version ||
      typeof integrity !== "string"
    )
      throw Error("Installed manifest differs from lockfile");
    const hooks: Record<string, string> = {};
    for (const event of ["preinstall", "install", "postinstall"]) {
      const command = manifest.scripts?.[event];
      if (typeof command === "string" && command) hooks[event] = command;
      if (
        event === "install" &&
        !hooks.preinstall &&
        !hooks.install &&
        manifest.gypfile !== false &&
        existsSync(join(dir, "binding.gyp"))
      )
        hooks.install = "node-gyp rebuild";
    }
    if (Object.keys(hooks).length)
      result.push({ dir, entry: { name, version, integrity, hooks } });
  }
  return result;
}
function show(e: Entry) {
  console.log(clean(label(e)) + "  " + fingerprint(e).slice(0, 12));
  for (const [hook, cmd] of Object.entries(e.hooks))
    console.log("  " + clean(hook) + "  " + clean(JSON.stringify(cmd)));
}
async function ask(prompt: string) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return "";
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return (await rl.question(prompt)).trim().toLowerCase();
  } finally {
    rl.close();
  }
}
export async function scripts(args: string[]) {
  const root = await realpath(process.cwd());
  const [action, target] = args;
  if (action === "list") {
    const items = await discover(
      root,
      await readFile(join(root, "package-lock.json"), "utf8"),
    );
    if (!items.length) console.log("No installed dependency hooks.");
    for (const item of items) show(item.entry);
    return 0;
  }
  if (action === "trusted" || action === "revoke") {
    const items = await trusted(root);
    if (action === "trusted") {
      if (!items.length) console.log("No trusted releases for this project.");
      items.forEach(show);
      return 0;
    }
    const matches = items.filter(
      (e) =>
        label(e) === target ||
        e.name === target ||
        fingerprint(e).slice(0, 12) === target,
    );
    if (!matches.length)
      throw Error("No matching approval. Run vajra scripts trusted.");
    for (const e of matches) await rm(join(store(root), fingerprint(e)));
    console.log("Revoked " + matches.length + " approvals.");
    return 0;
  }
  if (action === "approve" && target && args.length === 2) {
    const items = await discover(
      root,
      await readFile(join(root, "package-lock.json"), "utf8"),
    );
    const matches = items.filter(
      ({ entry: e }) => label(e) === target || e.name === target,
    );
    if (new Set(matches.map((m) => fingerprint(m.entry))).size !== 1)
      throw Error("Choose one installed release from vajra scripts list.");
    const e = matches[0]!.entry;
    show(e);
    if (
      (await ask(
        "Trust these hooks on future guarded installs? Type trust to confirm: ",
      )) !== "trust"
    )
      throw Error("Approval cancelled.");
    await save(root, e);
    console.log(
      "Approved for future guarded installs. Run vajra install to rebuild.",
    );
    return 0;
  }
  throw Error("Run vajra scripts --help");
}
export async function runHooks(
  project: string,
  stage: string,
  lock: string,
  skip: boolean,
) {
  const items = await discover(await realpath(stage), lock);
  if (!items.length) return;
  const root = await realpath(project);
  const approved = new Set((await trusted(root)).map(fingerprint));
  for (const { entry, dir } of items) {
    show(entry);
    const id = fingerprint(entry);
    if (skip || !supported) {
      console.log(
        skip
          ? "Skipped by --ignore-scripts"
          : "Skipped • macOS sandbox unavailable",
      );
      continue;
    }
    const choice = approved.has(id)
      ? "once"
      : await ask(
          "Run third-party hooks offline? [once/trust/skip/cancel] (skip) ",
        );
    if (!choice || choice === "skip") {
      console.log("Skipped • package may need setup.");
      continue;
    }
    if (choice !== "once" && choice !== "trust")
      throw Error("Installation cancelled.");
    await build(stage, dir, entry.hooks);
    if (choice === "trust") {
      await save(root, entry);
      approved.add(id);
    }
  }
}

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import {
  realpath,
  symlink,
  mkdtemp,
  rm,
  readdir,
  readFile,
  lstat,
} from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { clean } from "../review/scan.js";

export const supported =
  process.platform === "darwin" && existsSync("/usr/bin/sandbox-exec");
const profile = `(version 1)
(deny default)
(allow process-fork process-exec file-map-executable sysctl-read file-read-metadata)
(allow mach-lookup (global-name "com.apple.system.logger"))
(allow file-read* (literal "/") (subpath "/System/Library") (subpath "/System/Volumes/Preboot/Cryptexes/OS") (subpath "/System/Cryptexes/OS") (subpath "/usr") (subpath "/bin")
 (subpath "/Library/Developer") (subpath "/Applications/Xcode.app")
 (subpath "/opt/homebrew/Cellar") (subpath "/opt/homebrew/lib/node_modules/npm")
 (subpath "/private/var/db/dyld") (subpath "/private/var/select") (literal "/private/etc/localtime") (literal "/dev/null") (literal "/dev/urandom") (literal "/dev/random")
 (subpath (param "MODULES")) (subpath (param "TEMP")))
(allow file-write* (literal "/dev/null") (subpath (param "PKG")) (subpath (param "TEMP")))
(deny file-write* (subpath (param "NESTED")))
`;
async function inventory(root: string) {
  const out = new Map<string, string>();
  async function visit(dir: string) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        await visit(path);
        continue;
      }
      if (!entry.isFile())
        throw Error("Unsupported link or special file in build output");
      const stat = await lstat(path);
      if (
        stat.nlink !== 1 ||
        stat.size > 100 * 1024 * 1024 ||
        out.size >= 20000
      )
        throw Error("Build output exceeds limits or contains hard links");
      out.set(
        path.slice(root.length + 1),
        createHash("sha256")
          .update(await readFile(path))
          .digest("hex"),
      );
    }
  }
  await visit(root);
  return out;
}
export async function build(
  stage: string,
  dir: string,
  hooks: Record<string, string>,
) {
  if (!supported) throw Error("Sandbox unavailable. No hooks executed.");
  const modules = await realpath(join(stage, "node_modules")),
    pkg = await realpath(dir);
  if (!pkg.startsWith(modules + "/") || pkg !== resolve(dir))
    throw Error("Invalid package build directory");
  const before = await inventory(pkg);
  const temp = await realpath(await mkdtemp(join(tmpdir(), "vajra-build-")));
  const bin = dirname(process.execPath);
  const gyp =
    "/opt/homebrew/lib/node_modules/npm/node_modules/node-gyp/bin/node-gyp.js";
  try {
    if (existsSync(gyp)) await symlink(gyp, join(temp, "node-gyp"));
    for (const [event, command] of Object.entries(hooks)) {
      try {
        execFileSync(
          "/usr/bin/sandbox-exec",
          [
            "-D",
            "PKG=" + pkg,
            "-D",
            "NESTED=" + join(pkg, "node_modules"),
            "-D",
            "MODULES=" + modules,
            "-D",
            "TEMP=" + temp,
            "-p",
            profile,
            "/bin/sh",
            "-c",
            command,
          ],
          {
            cwd: pkg,
            timeout: 60000,
            killSignal: "SIGKILL",
            maxBuffer: 1024 * 1024,
            env: {
              OPENSSL_CONF: "/dev/null",
              HOME: temp,
              PYTHONDONTWRITEBYTECODE: "1",
              CLANG_MODULE_CACHE_PATH: temp,
              TMPDIR: temp,
              PATH: [
                join(pkg, "node_modules/.bin"),
                join(modules, ".bin"),
                bin,
                temp,
                "/usr/bin",
                "/bin",
              ].join(":"),
              npm_lifecycle_event: event,
              npm_config_nodedir: dirname(bin),
              npm_package_json: join(pkg, "package.json"),
            },
            stdio: ["ignore", "pipe", "pipe"],
          },
        );
      } catch (e) {
        throw Error(
          "Sandboxed " +
            event +
            " failed. Installation stopped. " +
            clean(String((e as { stderr?: Buffer }).stderr ?? "")).slice(-400),
        );
      }
    }
    const after = await inventory(pkg);
    const changed = [...new Set([...before.keys(), ...after.keys()])].filter(
      (k) => before.get(k) !== after.get(k),
    );
    if (changed.includes("package.json"))
      throw Error("Build modified its manifest. Installation stopped.");
    console.log(
      "Build changed " + changed.length + " files",
      ...changed.slice(0, 20).map(clean),
    );
    return changed;
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

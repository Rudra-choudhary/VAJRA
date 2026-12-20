import { build } from "esbuild";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  mkdir,
  readFile,
  writeFile,
  copyFile,
  mkdtemp,
  rm,
  readdir,
} from "node:fs/promises";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";

const repo = "Rudra-choudhary/VAJRA";
const { version } = JSON.parse(await readFile("package.json", "utf8"));
assert.match(version, /^\d+\.\d+\.\d+$/);
const out = resolve("dist/channels");
const base =
  "https://raw.githubusercontent.com/" + repo + "/distribution/v" + version;
const release = join(out, "v" + version);
const temp = await mkdtemp(join(tmpdir(), "vajra-portable-"));
const archive = "vajra-" + version + ".zip";
const tgz = "vajra-guard-" + version + ".tgz";
const digest = async (name) =>
  createHash("sha256")
    .update(await readFile(join(release, name)))
    .digest("hex");
try {
  await mkdir(release, { recursive: true });
  await mkdir(join(out, "Formula"), { recursive: true });
  await copyFile(join("dist", tgz), join(release, tgz));
  for (const file of ["LICENSE", "LICENSE-MIT", "README.md"]) {
    await copyFile(file, join(out, file));
    await copyFile(file, join(temp, file));
  }
  const built = await build({
    entryPoints: ["apps/cli/dist/index.js"],
    outfile: join(temp, "vajra.mjs"),
    platform: "node",
    target: "node22",
    format: "esm",
    bundle: true,
    metafile: true,
    minify: false,
    banner: {
      js: "import {createRequire as nodeRequire} from 'node:module'; const require=nodeRequire(import.meta.url), __filename=import.meta.filename, __dirname=import.meta.dirname;",
    },
  });
  const modules = new Set(
    Object.keys(built.metafile.inputs)
      .map((f) => f.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)/)?.[1])
      .filter(Boolean),
  );
  // tar ships prebundled modules that are absent from esbuild input paths.
  for (const path of modules) {
    const meta = JSON.parse(await readFile(join(path, "package.json"), "utf8"));
    for (const dep of Object.keys(meta.dependencies ?? {}))
      modules.add("node_modules/" + dep);
  }
  let notices =
    "Third-party code bundled with esbuild. Original notices follow.\n";
  for (const path of [...modules].sort()) {
    const manifest = JSON.parse(
      await readFile(join(path, "package.json"), "utf8"),
    );
    const names = (await readdir(path)).filter((f) =>
      /^(licen[cs]e|.*notice)/i.test(f),
    );
    assert.ok(names.length, path);
    notices += "\n" + manifest.name + "@" + manifest.version + "\n";
    for (const name of names)
      notices += (await readFile(join(path, name), "utf8")) + "\n";
  }
  await writeFile(join(temp, "THIRD-PARTY.txt"), notices);
  await writeFile(
    join(temp, "vajra.cmd"),
    '@echo off\r\nnode "%~dp0vajra.mjs" %*\r\n',
  );
  await writeFile(
    join(temp, "vajra"),
    '#!/bin/sh\nexec node "$(dirname "$0")/vajra.mjs" "$@"\n',
    { mode: 0o755 },
  );
  assert.match(
    execFileSync(join(temp, "vajra"), ["--help"], {
      cwd: temp,
      encoding: "utf8",
    }),
    /vajra scan/,
  );
  execFileSync(
    "zip",
    ["-Xq", join(temp, archive), ...(await readdir(temp)).sort()],
    { cwd: temp },
  );
  await copyFile(join(temp, archive), join(release, archive));
  const sha = await digest(archive);
  await writeFile(
    join(release, "SHA256SUMS"),
    sha + "  " + archive + "\n" + (await digest(tgz)) + "  " + tgz + "\n",
  );
  await writeFile(
    join(out, "Formula/vajra.rb"),
    `class Vajra < Formula
  desc "Review npm releases against their source before installing"
  homepage "https://github.com/${repo}"
  url "${base}/${archive}"
  version "${version}"
  sha256 "${sha}"

  depends_on "node"

  def install
    libexec.install "vajra.mjs", "LICENSE", "LICENSE-MIT", "THIRD-PARTY.txt"
    (bin/"vajra").write_env_script libexec/"vajra.mjs", PATH: "#{Formula["node"].opt_bin}:$PATH"
    chmod 0755, libexec/"vajra.mjs"
  end

  test do
    assert_match "vajra scan", shell_output("#{bin}/vajra --help")
  end
end
`,
  );
  await writeFile(
    join(out, "vajra.json"),
    JSON.stringify(
      {
        version,
        description: "Review npm releases against source",
        homepage: "https://github.com/" + repo,
        license: {
          identifier: "Proprietary",
          url: "https://github.com/" + repo + "/blob/distribution/LICENSE",
        },
        depends: "nodejs",
        url: base + "/" + archive,
        hash: sha,
        bin: "vajra.cmd",
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    "Distribution files in",
    out,
    modules.size,
    "third-party notices",
  );
} finally {
  await rm(temp, { recursive: true, force: true });
}

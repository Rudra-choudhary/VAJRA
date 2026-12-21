import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
const dir = await mkdtemp(join(tmpdir(), "vajra-cli-"));
try {
  const version = JSON.parse(await readFile("package.json", "utf8")).version;
  const archive = resolve("dist", "vajra-guard-" + version + ".tgz");
  await writeFile(join(dir, "package.json"), '{"private":true}');
  const opts = {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, VAJRA_MODEL: "none" },
  };
  execFileSync(
    process.execPath,
    [
      process.env.npm_execpath,
      "install",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      archive,
    ],
    { ...opts, stdio: "inherit" },
  );
  const run = (...args) =>
    execFileSync(
      process.execPath,
      [join(dir, "node_modules/vajra-guard/vajra.mjs"), ...args],
      opts,
    );
  assert.match(run("--help"), /vajra scan/);
  assert.match(run("explain", "-h"), /vajra explain/);
  assert.match(run("doctor"), /npm +\d+/);
  assert.match(run("shell-init", "powershell"), /vajra.cmd install/);
  assert.match(run("cache", "status"), /stored reviews/);
  if (process.argv.includes("--live")) {
    opts.cwd = join(dir, "consumer");
    await mkdir(opts.cwd);
    await writeFile(join(opts.cwd, "package.json"), '{"private":true}');
    console.log(run("scan", "is-number@7.0.0", "--core", "--fresh"));
    const second = JSON.parse(
      run("scan", "is-number@7.0.0", "--core", "--json"),
    );
    assert.equal(second[0].artifact.name, "is-number");
    await writeFile(join(opts.cwd, "review.json"), JSON.stringify(second));
    assert.match(run("explain", "review.json", "--core"), /is-number@7.0.0/);
    console.log(
      run("install", "is-number@7.0.0", "--core", "--ignore-scripts", "-E"),
    );
    const read = async (file) =>
      JSON.parse(await readFile(join(opts.cwd, file), "utf8"));
    assert.equal(
      (await read("package.json")).dependencies["is-number"],
      "7.0.0",
    );
    assert.equal(
      (await read("package-lock.json")).packages["node_modules/is-number"]
        .version,
      "7.0.0",
    );
    assert.equal(
      (await read("node_modules/is-number/package.json")).version,
      "7.0.0",
    );
  }
  console.log("Packaged CLI passed");
} finally {
  await rm(dir, { force: true, recursive: true });
}

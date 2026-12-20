import { build } from "esbuild";
import { chmod, copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
const dir = resolve("dist/npm");
await mkdir(dir, { recursive: true });
const pkg = async (path) =>
  JSON.parse(await readFile(path + "/package.json", "utf8"));
const { version, engines } = await pkg(".");
const dependencies = {};
for (const name of ["diff", "tar", "typescript", "zod"])
  dependencies[name] = (await pkg("node_modules/" + name)).version;
await build({
  entryPoints: ["apps/cli/dist/index.js"],
  outfile: dir + "/vajra.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  external: Object.keys(dependencies),
  banner: {
    js: "import {createRequire as createNodeRequire} from 'node:module'; const require=createNodeRequire(import.meta.url);",
  },
});
await chmod(dir + "/vajra.mjs", 0o755);
for (const file of ["LICENSE", "LICENSE-MIT", "README.md"])
  await copyFile(file, dir + "/" + file);
await writeFile(
  dir + "/package.json",
  JSON.stringify(
    {
      name: "vajra-guard",
      license: "SEE LICENSE IN LICENSE",
      version,
      description:
        "Compare npm releases with source before installing dependencies",
      engines,
      type: "module",
      bin: { vajra: "vajra.mjs" },
      files: ["vajra.mjs", "LICENSE-MIT"],
      dependencies,
    },
    null,
    2,
  ) + "\n",
);
execFileSync(
  process.execPath,
  [
    process.env.npm_execpath,
    "pack",
    "--ignore-scripts",
    "--pack-destination",
    resolve("dist"),
  ],
  { cwd: dir, stdio: "inherit" },
);

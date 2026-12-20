import { it, expect } from "vitest";
import {
  mkdtemp,
  writeFile,
  mkdir,
  rm,
  realpath,
  readFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { discover, fingerprint, runHooks } from "./scripts.js";
import { build, supported } from "./sandbox.js";
it("binds trust to the release, digest and commands", () => {
  const e = {
    name: "demo",
    version: "1.0.0",
    integrity: "a",
    hooks: { install: "echo one" },
  };
  for (const patch of [
    { version: "1.0.1" },
    { integrity: "b" },
    { hooks: { install: "echo two" } },
  ])
    expect(fingerprint({ ...e, ...patch })).not.toBe(fingerprint(e));
});
it("detects implicit native builds and skips unapproved hooks", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "test-vajra-")));
  try {
    const dir = join(root, "node_modules/demo");
    await mkdir(dir, { recursive: true });
    await writeFile(
      join(dir, "package.json"),
      JSON.stringify({
        name: "demo",
        version: "1",
        scripts: { postinstall: "touch marker" },
      }),
    );
    await writeFile(join(dir, "binding.gyp"), "{}");
    const lock = JSON.stringify({
      packages: { "node_modules/demo": { version: "1", integrity: "test" } },
    });
    expect((await discover(root, lock))[0]?.entry.hooks.install).toBe(
      "node-gyp rebuild",
    );
    await runHooks(root, root, lock, true);
    await expect(readFile(join(dir, "marker"))).rejects.toThrow();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
it.skipIf(!supported)("confines a Node build to its package", async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "test-vajra-")));
  try {
    const dir = join(root, "node_modules/demo");
    await mkdir(dir, { recursive: true });
    await writeFile(join(root, "private"), "private");
    expect(
      await build(root, dir, {
        install: `node -e 'require("fs").writeFileSync("result","ok")'`,
      }),
    ).toEqual(["result"]);
    for (const cmd of [
      "cat ../../private",
      "echo changed > ../../private",
      "node -e 'require(\"net\").createServer().listen(0)'",
    ])
      await expect(build(root, dir, { install: cmd })).rejects.toThrow();
    expect(await readFile(join(root, "private"), "utf8")).toBe("private");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

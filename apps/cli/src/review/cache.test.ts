import { expect, it, vi } from "vitest";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { analyze } from "@vajra/engine";
import { dependencies, request } from "../../../../packages/engine/src/testing.js";
import { reviewPlan, key } from "./cache.js";
import { npmCommand } from "../install/npm.js";
const item = { name: "demo-package", version: "1.0.0", integrity: "fixture" };
it("reuses only matching passes and discards stale, invalid or failed refreshes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vajra-review-"));
  try {
    const deps = dependencies(false);
    delete deps.model;
    deps.allowCore = true;
    const report = await analyze(
      { ...request, source: { kind: "auto" } },
      deps,
    );
    const review = vi.fn(async () => report);
    const run = (fresh = false) =>
      reviewPlan([item], dir, "core", review, fresh, dir);
    expect((await run()).hits).toBe(0);
    expect((await run()).hits).toBe(1);
    expect(review).toHaveBeenCalledTimes(1);
    expect(
      (
        await reviewPlan(
          [item, { ...item, integrity: "other" }],
          dir,
          "core",
          review,
          false,
          dir,
        )
      ).hits,
    ).toBe(1);
    const id = key(item, "core"),
      file = join(dir, id + ".json");
    expect(key(item, "required")).not.toBe(id);
    await writeFile(file, "invalid");
    expect((await run()).hits).toBe(0);
    await writeFile(
      file,
      JSON.stringify({
        key: id,
        report: { ...report, createdAt: new Date(0).toISOString() },
      }),
    );
    expect((await run()).hits).toBe(0);
    review.mockRejectedValueOnce(Error("offline"));
    expect((await run(true)).rows[0]).toMatchObject({ error: "offline" });
    expect((await run()).hits).toBe(0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
it.each([
  ["core", 3],
  ["auto", 2],
  ["required", 2],
] as const)(
  "bounds %s work and preserves failure order",
  async (mode, limit) => {
    let active = 0,
      peak = 0;
    const plan = Array.from({ length: 7 }, (_, i) => ({
      ...item,
      name: "test" + i,
    }));
    const { rows } = await reviewPlan(
      plan,
      "",
      mode,
      async (r) => {
        peak = Math.max(peak, ++active);
        await new Promise((resolve) =>
          setTimeout(resolve, r.name === "test0" ? 20 : 1),
        );
        active--;
        throw Error(r.name);
      },
      false,
      join(tmpdir(), "vajra-unused"),
    );
    expect(peak).toBe(limit);
    expect(rows.map((r) => ("error" in r ? r.error : ""))).toEqual(
      plan.map((r) => r.name),
    );
  },
);
it("runs npm through node on Windows", () => {
  expect(npmCommand("win32")[0]).toBe(process.execPath);
  expect(npmCommand("win32")[1]).toMatch(/npm-cli.js$/);
  expect(npmCommand("linux")).toEqual(["npm"]);
});

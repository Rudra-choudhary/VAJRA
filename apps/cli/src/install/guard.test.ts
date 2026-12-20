import { it, expect } from "vitest";
import { parse, releases } from "./guard.js";
import { clean, verdict } from "../review/scan.js";
import type { AnalysisReport } from "@vajra/contracts";
it("accepts scoped ranges and rejects alternate install sources", () => {
  expect(parse(["-D", "@scope/test@^2.0.0"], true).specs).toEqual([
    "@scope/test@^2.0.0",
  ]);
  for (const bad of [
    "--prefix",
    "--ignore-scripts=false",
    "file:local",
    "../foo",
    "git+https://github.com/a/b",
    "--global",
  ])
    expect(() => parse([bad], true)).toThrow();
});
it("includes nested versions and rejects inconsistent integrity", () => {
  const a = {
    version: "1.0.0",
    integrity: "sha512-" + Buffer.alloc(64).toString("base64"),
    resolved: "https://registry.npmjs.org/a/-/a-1.0.0.tgz",
  };
  const lock = {
    lockfileVersion: 3,
    packages: {
      "node_modules/a": a,
      "node_modules/b/node_modules/a": { ...a, version: "2.0.0" },
    },
  };
  expect(releases(lock)).toHaveLength(2);
  lock.packages["node_modules/b/node_modules/a"] = {
    ...a,
    integrity: "sha512-" + Buffer.alloc(64, 1).toString("base64"),
  };
  expect(() => releases(lock)).toThrow(/Conflicting/);
});
it("blocks suspicious changes and incomplete model assessments", () => {
  const r = {
    status: "completed",
    model: { status: "used" },
    coverage: { skippedFiles: 0 },
    source: { confidence: "medium" },
    findings: [],
  } as unknown as AnalysisReport;
  expect(verdict(r)).toBe(0);
  expect(verdict({ ...r, status: "partial" })).toBe(2);
  expect(
    verdict({
      ...r,
      findings: [
        {
          classification: "suspicious_change",
          severity: "medium",
        } as AnalysisReport["findings"][number],
      ],
    }),
  ).toBe(1);
  expect(clean("\x1b[2J\nPASS")).not.toContain("\x1b");
});

import { analyze } from "@vajra/engine";
import { dependencies, request } from "../../../../packages/engine/src/testing.js";
import { decode, status, render } from "../terminal/report.js";
it("allows a complete Core review but still blocks tampering and missing source", async () => {
  for (const variant of ["clean", "tampered", "missing"]) {
    const deps = dependencies(variant === "tampered");
    delete deps.model;
    deps.allowCore = true;
    if (variant === "missing")
      deps.ingestion.fetchGithubSnapshot = async () => {
        throw Error("Unavailable");
      };
    const rows = decode(await analyze(request, deps));
    expect(status(rows)).toBe(
      variant === "clean" ? 0 : variant === "tampered" ? 1 : 2,
    );
    expect(render(rows, "scan")).toContain("Core mode");
  }
});
it("keeps failed AI visible when fallback is allowed", async () => {
  const deps = dependencies(false);
  deps.allowCore = true;
  deps.model = {
    id: "offline",
    async complete() {
      throw Error("offline");
    },
  };
  const report = await analyze(request, deps);
  expect(report.model.status).toBe("failed");
  expect(status([report])).toBe(0);
  expect(() => parse(["--core", "--require-ai"], false)).toThrow();
});

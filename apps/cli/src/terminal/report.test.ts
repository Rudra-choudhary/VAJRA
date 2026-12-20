import { readFileSync } from "node:fs";
import { it, expect } from "vitest";
import { decode, render, status } from "./report.js";
const fixture = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(
        "../../../../packages/contracts/fixtures/" + name + ".json",
        import.meta.url,
      ),
      "utf8",
    ),
  ).job.report;
it("keeps the block visible when another review fails", () => {
  const rows = decode([
    fixture("clean"),
    { release: "offline@1", error: "unavailable" },
    fixture("suspicious"),
  ]);
  const out = render(rows, "install", false, 65);
  expect(status(rows)).toBe(2);
  expect(out).toContain("BLOCKED");
  expect(out).toContain("1 flagged");
  expect(out).toContain("1 incomplete");
  expect(out.indexOf("FLAGGED")).toBeLessThan(out.indexOf("INCOMPLETE"));
  expect(out).toContain("install.js:2");
  expect(out).toContain("Project files unchanged");
});
it("reopens reports offline and expands routine items on demand", () => {
  const rows = decode(fixture("clean"));
  const summary = render(rows, "saved");
  expect(status(rows)).toBe(0);
  expect(summary).toContain("No live checks ran");
  expect(summary).not.toContain("test/check.js");
  expect(render(rows, "saved", true)).toContain("test/check.js");
});
it("rejects corrupt results and strips terminal controls", () => {
  expect(() => decode([])).toThrow();
  expect(() => decode({ status: "completed" })).toThrow();
  expect(
    render(decode([{ release: "bad", error: "\x1b[2J\nPASSED" }]), "saved"),
  ).not.toContain("\x1b");
});
it("puts the residual risk immediately below the green result", () => {
  const rows = decode(fixture("clean"));
  const [headline, risk] = render(rows, "scan", false, 80, true).split("\n");
  expect(headline).toBe("\x1b[1;32m✓ Vajra found no issues.\x1b[0m");
  expect(risk).toBe("The package could still be harmful.");
  expect(render(rows, "scan", false, 80, false)).not.toContain("\x1b");
});
it("never gives a clean headline to warnings, failed checks or suspicious changes", () => {
  const warning = fixture("clean");
  warning.findings[0].severity = "low";
  for (const [row, tone] of [
    [warning, 33],
    [fixture("partial"), 31],
    [fixture("suspicious"), 31],
    [{ release: "unavailable", error: "timeout" }, 33],
  ] as const) {
    const out = render(decode(row), "scan", false, 80, true);
    expect(out.startsWith("\x1b[1;" + tone + "m")).toBe(true);
    expect(out).not.toContain("Vajra found no issues");
  }
});

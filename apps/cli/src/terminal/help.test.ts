import { it, expect } from "vitest";
import { helpFor } from "./help.js";
it("keeps the command list short and the full guide discoverable", () => {
  expect(helpFor(undefined, [])).toBe(helpFor("-h", []));
  expect(
    helpFor("-h", [])!
      .split("\n")
      .every((line) => line.startsWith("  vajra ")),
  ).toBe(true);
  expect(helpFor("help", [])).toContain("Review exit codes");
});
it("routes aliases, nested commands and options to help before dispatch", () => {
  expect(helpFor("i", ["axios", "--help"])).toBe(helpFor("help", ["install"]));
  expect(helpFor("watch", ["remove", "--help"])).toContain("entry ID");
  expect(helpFor("scan", ["-h"])).not.toContain("\n");
  expect(helpFor("scan", ["axios"])).toBeUndefined();
  expect(() => helpFor("help", ["constructor"])).toThrow("Unknown command");
});

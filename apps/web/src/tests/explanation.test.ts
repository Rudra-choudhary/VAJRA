import { expect, it, vi } from "vitest";
import {
  explanationPrompt,
  readExplanation,
  reviewFacts,
} from "@vajra/contracts";
import { FIXTURES } from "../api/fixtures/index.js";
import { explainInBrowser } from "../components/LocalExplanation.js";
const report = FIXTURES.suspicious.job.report!;
it("keeps user-controlled strings out of prompts", () => {
  const sample = structuredClone(report);
  sample.artifact.name = "sensitive-project";
  sample.findings[0]!.ruleId = "sensitive-rule";
  sample.findings[0]!.explanation = "sensitive-content";
  sample.files[0]!.packagePath = "sensitive-path";
  sample.model.summary = "sensitive-summary";
  expect(explanationPrompt(sample)).not.toMatch(
    /sensitive-(project|rule|content|path|summary)/,
  );
  expect(reviewFacts(sample).suspicious).toBeGreaterThan(0);
  expect(reviewFacts(FIXTURES.partial.job.report!).incomplete).toBe(true);
});
it.each(["unavailable", "downloadable", "downloading"])(
  "does not start a model when %s",
  async (state) => {
    const create = vi.fn();
    expect(
      await explainInBrowser(
        report,
        { availability: async () => state, create },
        new AbortController().signal,
      ),
    ).toBeNull();
    expect(create).not.toHaveBeenCalled();
  },
);
it("closes the session after successful and failed prompts", async () => {
  const destroy = vi.fn();
  const prompt = vi
    .fn()
    .mockResolvedValueOnce("Review the changed script.")
    .mockRejectedValueOnce(Error("offline"));
  const run = () =>
    explainInBrowser(
      report,
      {
        availability: async () => "available",
        create: async () => ({ prompt, destroy }),
      },
      new AbortController().signal,
    );
  expect(await run()).toContain("changed script");
  await expect(run()).rejects.toThrow("offline");
  expect(destroy).toHaveBeenCalledTimes(2);
});
it.each([
  "",
  "safe to install",
  "npm install foo",
  "https://example.com",
  "x".repeat(901),
  "a\u202Eb",
])("rejects unsafe or unusable output %#", (text) =>
  expect(readExplanation(text)).toBeNull(),
);

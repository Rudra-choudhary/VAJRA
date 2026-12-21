import { createElement } from "react";
import { renderToStaticMarkup as render } from "react-dom/server";
import { it, expect } from "vitest";
import { FIXTURES } from "../api/fixtures/index.js";
import { ReportOverview } from "../components/ReportOverview.js";
import { ProgressView } from "../components/ProgressView.js";
import { Header } from "../components/Header.js";
import { Account } from "../components/Account.js";
for (const [key, title] of [
  ["clean", "No suspicious changes detected"],
  ["suspicious", "Suspicious changes detected"],
  ["partial", "Suspicious changes detected"],
] as const) {
  it("summarizes " + key + " scans with a next step", () => {
    const markup = render(
      createElement(ReportOverview, { report: FIXTURES[key].job.report! }),
    );
    expect(markup).toContain(title);
    expect(markup).toContain("Next step");
  });
}
it("never clears incomplete checks even without a suspicious finding", () => {
  const clean = FIXTURES.clean.job.report!;
  for (const report of [
    { ...clean, status: "partial" as const },
    { ...clean, coverage: { ...clean.coverage, comparedFiles: 0 } },
  ]) {
    expect(render(createElement(ReportOverview, { report }))).toContain(
      "Comparison incomplete",
    );
  }
});
it("reports server stages without claiming an AI review", () => {
  const markup = render(
    createElement(ProgressView, {
      job: { id: "test", stage: "comparing", status: "running" },
    }),
  );
  expect(markup).toContain("Step 4 of 6");
  expect(markup).toContain('aria-current="step"');
  expect(markup).not.toContain("AI model");
});
it("offers account controls only on hosted sessions, with deletion gated", () => {
  const header = (provider: string) =>
    render(
      createElement(Header, {
        provider,
        activeTab: "review",
        serverOnline: true,
        onTabChange: () => {},
      }),
    );
  expect(header("github")).toContain("tab-account");
  expect(header("local")).not.toContain("tab-account");
  const html = render(createElement(Account, { provider: "google" }));
  expect(html).toContain("Google workspace");
  expect(html).not.toContain("Permanently delete workspace");
});

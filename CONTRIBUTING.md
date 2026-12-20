# Contributing to VAJRA

Bug reports, tests, documentation and pull requests are welcome. Review
[LICENSE](LICENSE) and [LICENSE-MIT](LICENSE-MIT) first. Use the current
CLI development branch `codex/cli-guard` for CLI changes. The distribution
branch contains generated packages and cannot accept source changes.

1. Fork the repository, create a topic branch, use Node 26 and run
   `npm ci --ignore-scripts` followed by `npm run build`.
2. Add a small failing test beside the affected module. Use synthetic
   fixtures and remove tokens, personal paths and private package excerpts.
3. Run `npm run check`. For packaging changes also run `npm run dist:cli`
   on macOS or Linux. For UI changes run `npm run build --workspace @vajra/web`.
4. Open a PR describing the affected command, previous and expected result,
   test evidence, platform, any changed limitations and third-party notices.

Retain copyright in your work. For new original code, explicitly include
this statement in the PR if you agree to it.

> I have the right to submit these changes. I license my original additions
> under the VAJRA Source Available License in LICENSE and permit the project
> maintainers to build, modify, maintain and distribute them as part of
> official VAJRA releases under those terms.

Identify any separately licensed material and its origin. Maintainers should
resolve unclear permissions before merging. Do not include private archives,
API keys, personal databases or generated releases in source PRs.

To request reuse, open a GitHub issue titled “Reuse request” with the files,
revision, use case and planned distribution. Wait for written approval from
the applicable rights holders before relying on rights outside the license.

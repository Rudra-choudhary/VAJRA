# VAJRA

**Compare what npm ships with the source you expected.** VAJRA reviews package archives, shows where the files differ and can stop a guarded installation when the review finds suspicious changes or cannot finish.

[Install](#download-the-cli) · [Feature map](#feature-map-and-mvp-status) · [Review decisions](#read-the-result) · [Web app](#run-locally) · [Debugging](#where-to-debug) · [License](#license-and-contributions)

## Download the CLI

Choose **one** installation method. The CLI requires Node.js 22 or newer and npm. Development uses Node 26. The web dashboard, server and AI models are separate. These packages are maintained by the project and delivered from GitHub.

### macOS with Homebrew

Clone the project tap once. The separate branch holds only the distribution files. Check the [formula](https://github.com/Rudra-choudhary/VAJRA/blob/distribution/Formula/vajra.rb) before installing.

```sh
git clone --single-branch --branch distribution https://github.com/Rudra-choudhary/VAJRA.git "$(brew --repository rudra-choudhary/vajra)"
# On Homebrew versions with tap trust, grant access only to this formula
brew trust --formula rudra-choudhary/vajra/vajra
brew install rudra-choudhary/vajra/vajra
```

If the tap is already cloned, skip the first command. Older versions without `brew trust` can skip the trust command. If another installation already owns `vajra`, remove that installation before switching managers.

Update with `brew update` and `brew upgrade rudra-choudhary/vajra/vajra`. Remove with `brew uninstall rudra-choudhary/vajra/vajra`.

### Linux with npm

With Node and npm on your PATH, use the versioned tarball directly. This method also works on macOS and Windows with npm.

```sh
npm install --global --ignore-scripts https://raw.githubusercontent.com/Rudra-choudhary/VAJRA/distribution/v0.1.0/vajra-guard-0.1.0.tgz
```

Use an npm prefix writable by your user. To update, install the new versioned URL. Remove with `npm uninstall --global vajra-guard`.

### Windows with Scoop

From PowerShell with Scoop installed, review the [manifest](https://github.com/Rudra-choudhary/VAJRA/blob/distribution/vajra.json), then run

```powershell
scoop install https://raw.githubusercontent.com/Rudra-choudhary/VAJRA/distribution/vajra.json
vajra.cmd doctor
```

The manifest depends on Node.js. For a new version, reinstall from the updated manifest. Remove with `scoop uninstall vajra`. Native Windows support awaits verification on Windows.

### Portable download

[ZIP with launchers and bundled libraries](https://raw.githubusercontent.com/Rudra-choudhary/VAJRA/distribution/v0.1.0/vajra-0.1.0.zip) · [SHA-256 checksums](https://raw.githubusercontent.com/Rudra-choudhary/VAJRA/distribution/v0.1.0/SHA256SUMS) · [Source and issue reports](https://github.com/Rudra-choudhary/VAJRA/tree/codex/cli-guard)

Check the archive against the checksum list with `shasum -a 256` on macOS, `sha256sum` on Linux or `Get-FileHash` in PowerShell. Extract into a new folder and run `node vajra.mjs doctor` there. Checksums detect changed downloads. They are hosted with the artifacts and do not independently authenticate the publisher.

## First review

```sh
vajra doctor
vajra scan is-number@7.0.0 --core --details
```

To review an existing project, run `vajra scan` beside its npm lockfile. To add a dependency after review, run `vajra install is-number@7.0.0` in a standalone npm project. This replaces the installed dependency tree on success. Read [build approvals](#dependency-build-approvals) first if any package needs setup.

## Feature map and MVP status

The **minimum viable product (MVP)** answers three questions for a single release. What changed between source and publication? Which changes deserve inspection? What evidence supports that decision? The following labels describe scope and maturity, without claiming a security certification.

| Capability | How it works | What it cannot do |
| --- | --- | --- |
| MVP · Package retrieval | Fetch an exact public npm release and verify the archive against registry SHA-512. API users can instead supply an archive. | An uploaded file has no automatic proof of npm origin. Matching a digest cannot establish publisher intent. |
| MVP · Source resolution | Use a supplied GitHub commit or source archive, otherwise try release metadata and matching tags. Look for the appropriate package root. | A publisher-supplied gitHead is unverified. Tag-only matches have low confidence. Conflicting tags or ambiguous roots can prevent comparison. |
| MVP · Comparison | Hash files by path, classify added, removed, modified and identical files, show bounded text differences and coverage. | Cannot reconstruct a build or prove that a minified bundle matches its source semantically. |
| MVP · Rules and evidence | Check selected new calls, executable additions, environment access and lifecycle changes. Link findings to available evidence. | Cannot observe runtime behavior, reliably detect obfuscation or find every vulnerability. Malicious code already present on both sides can match exactly. |
| MVP · Review dashboard | Demo uses synthetic examples. Live connects to Fastify, queues work, stores reports in SQLite and displays searchable files, evidence, history and exports. | Demo data says nothing about real packages. No built-in account isolation or distributed job queue. |
| CLI · Core and AI | Core runs deterministic checks. Ollama can explain selected changes. Use `--require-ai` to reject unavailable inference. | AI can be wrong and cannot override evidence. Core still needs network access for uncached registry scans. |
| CLI · Dependency review | Resolve named specs independently, or read a v2+ project lock. Check unique direct and nested releases. | Cannot inspect arbitrary edits in the existing node_modules folder, audit private registries or replace a CVE scanner. |
| CLI · Guarded install | Stage a lock, scan its releases, run npm ci with hooks disabled, check for lock changes and replace project files after success. | Cannot guard every npm invocation. Unsupported project configurations stop the operation. Concurrent edits and local node_modules changes may be lost. |
| CLI · Faster repeats | Cache eligible results by integrity and review settings. Limit concurrent reviews to three in Core or two with AI. | Cannot detect upstream metadata changes on a cache hit. Local cache files are trusted and may contain source excerpts. |
| CLI · Offline reporting | Save JSON, replay reports offline, show grouped evidence and return automation-friendly status codes. | Replaying a report does not check its freshness or authenticity. |
| Experimental · Hook approval | Offer selective restricted builds on supported macOS systems after review. | Linux and Windows skip builds. Downloads and some native toolchains fail. Approved code can modify its own package. |
| Experimental · Shell integration | Opt in to Bash, Zsh or Windows PowerShell wrappers for npm install and npm i. | Other shells, npm ci, yarn, pnpm, IDEs and direct executables can bypass the wrapper. |
| MVP extension · Watchlist | Compare the latest npm version with the last recorded version and queue a new analysis on demand. | Does not follow every tag or intermediate release, notify users, update dependencies or continuously monitor by itself. |

## Read the result

| Terminal signal | Review exit code | What to do |
| --- | --- | --- |
| Green · No issues found | 0 | The configured checks passed. The package could still be harmful. |
| Yellow · Changes worth reviewing | 0 | Read nonblocking advisories before relying on the result. |
| Red · Suspicious changes | 1 | Inspect suspicious classifications or high-severity findings. Guarded installation stops. |
| Incomplete review or operational failure | 2 | Resolve missing source, skipped files, required AI failures or other errors and retry. Installation stops. |

An incomplete result takes priority in the exit code even if a red finding is also visible. These codes apply to `scan`, `install` and `report`. The API client `analyze` reports job completion and can return success for a completed analysis containing findings. Use `scan` for a CI decision. Set `NO_COLOR=1` for plain text.

## License and contributions

VAJRA accepts public contributions under [the contribution guide](https://github.com/Rudra-choudhary/VAJRA/blob/codex/cli-guard/CONTRIBUTING.md). The new covered work is **source available**. You can use VAJRA to check your own software, including in commercial CI, and fork it to submit improvements. Incorporating that covered code in another project requires prior written permission. [Request permission](https://github.com/Rudra-choudhary/VAJRA/issues/new). Earlier MIT material retains its original permissions. Read [LICENSE](LICENSE) and [LICENSE-MIT](LICENSE-MIT) for the exact boundary.

## Develop from source

Use the CLI source branch for all build instructions below. The distribution branch only contains downloads.

```sh
git clone --branch codex/cli-guard https://github.com/Rudra-choudhary/VAJRA.git
cd VAJRA
```

## Install a local release

From the checkout, use Node 26 and npm to build an independent CLI package. Share the generated archive with teammates. Only the last two commands are needed if you already have the archive at this path.

```sh
npm ci --ignore-scripts
npm run pack:cli
npm install -g --ignore-scripts ./dist/vajra-guard-0.1.0.tgz
vajra doctor
```

For Windows with standard Node and npm, use `vajra.cmd` in PowerShell. Preview `vajra.cmd shell-init powershell` and enable the wrapper for this session with `vajra.cmd shell-init powershell | Out-String | Invoke-Expression`. Remove it with `Remove-Item Function:npm`. Linux and Windows skip lifecycle hooks, including approved ones. Packages that rely on those hooks may need additional setup.

## Repeat reviews

Scan and install still inspect the dependency plan on each run. Vajra reuses passing reviews tied to a release commit for up to 24 hours in `~/.vajra/reviews-v1`. It checks the package, version, archive integrity, review mode, tool and rule versions, and AI settings where applicable. Local cache files are trusted. Use `--fresh` when source metadata or the model behind a tag may have changed. Use `vajra cache status` to count stored reviews or `vajra cache clear` to remove them. Clearing reviews preserves script approvals.

Vajra reviews up to three releases concurrently in Core or two with AI, keeping JSON results in plan order and grouping terminal output by urgency. A cache hit never grants script approval.

## Guard npm installs from your terminal

Use Node 26 and npm. Ollama is optional. From this checkout run the following once. Keep the checkout in place because npm links the executable to it.

```sh
npm ci --ignore-scripts
npm run build
npm link --ignore-scripts
vajra --help
```

### CLI help

Run `vajra` or `vajra -h` for the command list. Use `vajra --help` or `vajra help` for the full guide with examples, configuration and exit codes. For one command, `vajra scan -h` prints usage, while `vajra scan --help` and `vajra help scan` show the detailed reference.

### Dependency build approvals

After a passing scan, Vajra stages npm ci with scripts disabled. It shows dependency preinstall, install and postinstall commands, including implicit node-gyp builds. In a terminal choose once, trust, skip (default) or cancel for each package. Approval covers all displayed hooks for that release. Noninteractive runs skip unapproved hooks. Project scripts never run. Use `vajra install --ignore-scripts` to skip even trusted builds.

```sh
vajra scripts list
vajra scripts approve package-name@1.2.3
vajra scripts trusted
vajra install
vajra scripts revoke package-name
```

Approval applies on future guarded installs and is stored under ~/.vajra/approvals by project path, name, version, archive integrity and exact commands. Revoke removes future permission. Previously generated files remain until reinstallation. Review the package itself before trusting it. A hook can change executable files within its package.

The experimental macOS sandbox allows reads of staged dependencies and system tools, writes within the package and temporary directory, and no network access. Each hook has a 60 second timeout. Vajra reports changed files and rejects changes to package.json. Build failures stop publication. Unsupported platforms skip hooks. Packages needing downloads, unusual toolchains or npm-specific environment variables may require separate setup. Native compilation was checked with Homebrew Node on Apple Silicon. This is not a cross-platform isolation guarantee.

### Core mode

With no local model, Vajra automatically runs its deterministic checks. Use `vajra scan --core` or `vajra install --core package` to skip model discovery and inference. Core still needs registry and source access. It verifies archive integrity, compares source files, checks lifecycle changes and flags selected new network, execution and sensitive-data access patterns. It cannot establish malicious intent or prove generated code equivalent.

Run `vajra setup` for optional Ollama instructions. A failed model call falls back to Core and remains visible in the report. Use `--require-ai` to block instead. Missing source, incomplete deterministic inspection and suspicious changes still stop installs. The CLI does not automatically send data to a cloud provider.

### Terminal review flow

1. Check npm and the configured Ollama model with `vajra doctor`. This checks availability without starting inference.
2. Run `vajra scan` in a project with an npm lockfile to review its pinned releases without installing them. Use `vajra scan package@version` for a separate review of a proposed dependency.
3. Read the overall decision and next step first. Flagged packages appear above incomplete and passing ones. Use `--details` to expand informational findings, source evidence and limitations.
4. Save and reopen a review offline with the commands below. Reports may contain package excerpts. Missing releases appear as error entries alongside completed reports. Mixed blocked and incomplete scans exit 2 and still show all blocks.

```sh
vajra scan --json > review.json
vajra report review.json --details
```

Saved reports reflect their original inputs and are never used to authorize installs.

In a standalone npm project, run `vajra install is-number@7.0.0`. For automatic checks in the current Bash or Zsh session, enable the function below. Add the eval line to your shell profile only if you want it in future sessions.

```sh
eval "$(vajra shell-init)"
npm i is-number@7.0.0
# Disable for this shell
unset -f npm
```

The function intercepts interactive `npm install` and `npm i` with the verb first. Other commands, direct npm executables, IDEs, CI, pnpm and yarn bypass it. In CI call `vajra install` explicitly. No web server is required. Use `vajra scan is-number@7.0.0` for a read-only review or add `--json` for full reports. Scan resolves standalone specs independently of the current project.

Vajra stages the manifest and lockfile, resolves the full tree, and checks each unique release against its locked SHA-512 digest and candidate source. Local Gemma summarizes the review and interprets actionable findings using evidence IDs. Informational items remain in the rule report. Set `VAJRA_MODEL` to another installed model or `VAJRA_OLLAMA_URL` to a trusted endpoint. That endpoint receives package evidence. Uncached releases require separate reviews. AI can add inference time.

Exit 1 blocks suspicious or high findings. Exit 2 indicates an error or incomplete review, including unavailable inference when --require-ai is set. Exit 0 means the configured checks passed. It cannot certify safety. On success the installer replaces package.json, package-lock.json and node_modules with the staged npm ci result. Local edits under node_modules are lost. npm scripts stay disabled during staging. Vajra then offers selective dependency builds as described above. Avoid concurrent project edits during installation.

Supported inputs include public npm names, scoped names, simple versions, ranges and tags, plus -D and -E. With no package argument a lockfile is required. Workspaces, project .npmrc, overrides, shrinkwrap, local or Git dependencies, aliases, bundled dependencies and unsupported flags can cause refusal. Use trusted project manifests and npm configuration. The shell function is a convenience for developers, not a system security boundary.

## What Vajra does

For an analysis, Vajra:

1. Gets a package release from npm or reads an uploaded `.tgz` package archive.
2. Finds source code from the package's repository, a selected GitHub commit, or an uploaded source archive.
3. Selects the package folder, including the right package folder in a monorepo when it can identify it.
4. Compares package and source files using SHA-256 hashes and bounded text diffs.
5. Checks for suspicious differences, such as new network calls, process execution, dynamic code execution, sensitive environment access, changed lifecycle hooks, or executable files that only appear in the package.
6. Saves the report and file details in SQLite, then displays the results in the web app.

The report separates file status, findings, evidence, and coverage. A finding points to a file and, when available, a line or excerpt. Coverage shows files that were compared, skipped, or limited by processing rules.

## What the results mean

- **Identical:** The package and source file have the same SHA-256 hash.
- **Modified:** Both sides contain a file at the same path, but their contents differ.
- **Added:** A file appears in the published package but not in the selected source.
- **Removed:** A file appears in the selected source but not in the published package.
- **Skipped or limited:** Vajra could not fully inspect or compare the file. Review the report's limitations.

Different hashes mean the file contents differ. That can be a legitimate packaging or build change, or something that needs review. It is not, by itself, proof of tampering. Matching hashes mean the compared bytes are identical, but do not prove that the source or package is trustworthy.

## Requirements

- Node.js 22 or newer
- npm
- Optional for local AI explanations: [Ollama](https://ollama.com/) and the `qwen3.5:latest` model

## Run locally

From the repository root:

```sh
npm ci --ignore-scripts
npm run build
```

Start the API in one terminal:

```sh
npx tsx apps/server/src/index.ts
```

The API listens at `http://127.0.0.1:3000` by default. Check that it is running at `http://127.0.0.1:3000/api/health`.

Start the web app in a second terminal:

```sh
npm run dev --workspace @vajra/web
```

Open `http://127.0.0.1:5173`. The web app opens in **Demo mode** with synthetic sample reports. Click **Live API** in the header to connect it to the local API. Demo reports are examples only. They are not the result of analyzing a real package.

The local API uses these defaults:

- Database: `./data/vajra.db`
- Uploaded archives: `./data/uploads`
- Analysis workspaces: `./data/workspaces`
- API host and port: `127.0.0.1:3000`
- Model: `qwen3.5:latest` through local Ollama

These settings can be overridden with `VAJRA_DB`, `VAJRA_UPLOADS`, `VAJRA_WORKSPACE`, `HOST`, `PORT`, and `VAJRA_MODEL`.

## Use Qwen locally

Qwen adds a plain-language explanation and summary for selected rule findings. The deterministic checks produce the findings and evidence. Qwen cannot add new evidence locations or remove rule findings.

Install and start the model with Ollama:

```sh
ollama pull qwen3.5:latest
```

Then start the API as usual. To choose another model already installed in Ollama, set `VAJRA_MODEL` before starting the API. To disable model calls locally:

```sh
VAJRA_MODEL=none npx tsx apps/server/src/index.ts
```

`VAJRA_OLLAMA_URL` can point to a trusted local Ollama server. Vajra does not download models automatically and does not fall back to a cloud model. If Ollama is unavailable or its response cannot be validated, deterministic findings are retained and the report records the model issue, usually with a partial status.

## Analyze a package in the web app

In Live API mode, choose the package and source inputs:

### Published package

- **NPM Registry Package:** Enter the exact package name and version, such as `ms` and `2.1.3`.
- **Upload Package Archive:** Select a `.tgz` package archive from your computer.

### Source code

- **Automatic Source Resolution:** Let Vajra use available package metadata and repository references to locate source. The result may be unresolved or tentative if the metadata does not identify an exact source revision.
- **Explicit GitHub Commit:** Provide a GitHub repository URL and commit SHA to compare against a specific revision.
- **Upload Source Archive:** Upload a `.tgz` or `.tar.gz` source archive. ZIP files are unsupported. Set the package root if the package is inside a larger repository folder.

Submit the analysis and wait for it to finish. Review the top-level tampering assessment, findings, file list, diffs, evidence, model status, and coverage. Use **Export JSON** or **Export Markdown** to save the report.

## Run an analysis with the CLI

Only `analyze`, `watch` and `monitor` use the API. Start it first. These examples use the installed CLI from any directory.

Analyze an exact npm release and let Vajra resolve its source:

```sh
vajra analyze --name ms --version 2.1.3
```

Analyze an uploaded package archive:

```sh
vajra analyze --package ./package.tgz
```

Analyze an uploaded package and source archive together:

```sh
vajra analyze --package ./package.tgz --source ./source.tar.gz
```

Compare an npm release against a specific GitHub commit:

```sh
vajra analyze \
  --name ms \
  --version 2.1.3 \
  --repository https://github.com/vercel/ms \
  --commit 1c6264b795492e8fdecbc82cb8802fcfbfc08d26
```

Set `VAJRA_API_URL` to use a different Vajra API URL. The CLI prints job progress and outputs the final report as JSON. A partial or failed analysis exits with a non-zero status.

## Watch npm packages

The watchlist can track package names and check for newer npm releases through the API:

```sh
vajra watch add ms
vajra watch list
vajra monitor --once
# Replace WATCH_ID with the ID from watch list
vajra watch remove WATCH_ID
```

`monitor --once` checks the current watchlist and queues analyses when it finds new versions. It does not run continuously by itself. A scheduler or workflow must invoke it periodically.

## Archive and network safeguards

Vajra reads archive entries without extracting the archive to disk or running package code. It does not run package lifecycle hooks, install scripts, or build steps during analysis.

Ingestion applies bounded limits, including:

- 25 MiB compressed upload or download
- 100 MiB expanded archive content
- 5 MiB per archive entry
- 10,000 archive entries
- Maximum path depth of 32
- Expansion-ratio checks for large archives
- Network timeouts and a maximum of 3 redirects

Unsafe archive paths and unsupported entry types are rejected. Text previews are limited, and binary or oversized files may be reported as skipped or limited rather than fully compared. These safeguards reduce risk and resource use; they do not make arbitrary package files safe to execute. This applies during analysis. Approved builds during installation are a separate execution step.

## API endpoints

The local API currently provides:

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Health status |
| `POST` | `/api/uploads` | Upload a package or source archive |
| `POST` | `/api/analyses` | Create an analysis |
| `GET` | `/api/analyses` | List saved analyses |
| `GET` | `/api/analyses/:id` | Read an analysis and its status |
| `GET` | `/api/analyses/:id/files/:fileId` | Read compared file details |
| `GET` | `/api/analyses/:id/export` | Export a report |
| `GET`, `POST`, `DELETE` | `/api/watchlist` and `/api/watchlist/:id` | Manage watched packages |
| `POST` | `/api/monitor/once` | Check the watchlist once |

## Project layout

| Path | Contents |
| --- | --- |
| `apps/web` | React and Vite user interface |
| `apps/server` | Fastify API, analysis jobs, and HTTP routes |
| `apps/cli` | Local scans, guarded installs, terminal output and API client |
| `packages/engine` | Source resolution, comparison, deterministic rules, and model explanations |
| `packages/ingestion` | npm, GitHub, and archive retrieval and parsing |
| `packages/contracts` | Shared request, report, and API schemas |
| `packages/storage` | SQLite persistence |
| `packages/reports` | JSON and Markdown report output |
| `test-fixtures` | Synthetic clean and tampered package/source examples |
| `reports` | Saved example analysis reports |

### Where to debug

| Symptom | Start here | What to check |
| --- | --- | --- |
| The wrong command runs | `apps/cli/src/index.ts` and `terminal/help.ts` | Reproduce without a shell wrapper. Compare the resolved executable with the current build. |
| Package rejected before review | `apps/cli/src/install/guard.ts` and `npm.ts` | Inspect the package spec, lockfile version, registry, SHA-512 and project restrictions. |
| Result seems outdated | `apps/cli/src/review/cache.ts` and `scan.ts` | Run `vajra scan --core --fresh --details`. Compare source commit and coverage before changing rules. |
| Exit status or color looks wrong | `apps/cli/src/terminal/report.ts` | Save JSON, replay with `vajra report` and check for incomplete rows. Check `NO_COLOR` and terminal detection. |
| Native package fails after install | `apps/cli/src/install/scripts.ts` and `sandbox.ts` | Check skipped hooks, recorded approvals and build output. Approval cannot enable network access. |
| Wrong repository or file match | `packages/engine/src/source.ts`, `compare.ts`, `rules.ts` | Compare the selected root with an exact GitHub revision or a paired upload. |
| Download or archive fails | `packages/ingestion/src` | Inspect npm metadata, GitHub availability, tar layout and `limits.ts`. Do not run uploaded code. |
| AI missing or unexpected | `apps/cli/src/terminal/doctor.ts`, `packages/engine/src/model.ts` | Check the exact tag, endpoint, evidence validation and which process received the environment settings. |
| Web job stalls | `apps/server/src/routes`, `queue.ts`, `packages/storage` | Check health and the job ID. The server processes one job at a time. A restart can interrupt work. |
| UI shows a different result | `apps/web/src/api` and `components` | Check Demo versus Live, the proxy target, then inspect the API response and file ID. |
| Installed CLI differs from source | `scripts/release` | Rebuild from a clean checkout and run the packaged smoke test. |

Unit tests sit beside modules. `tests/e2e` exercises the service, `tests/fixtures/ingestion` contains archive edge cases and `test-fixtures/package-analysis` contains paired demos. Generated `dist/` files and private server data under `data/` stay out of source commits. Never edit generated JavaScript to fix a TypeScript source bug.

## Run checks

```sh
npm run build
npm run check
```

`npm run check` runs the repository's type checks and automated tests. The tests use deterministic fixtures and do not require a live npm package or an AI model.

### Release checks

Run `npm run dist:cli` on a clean macOS or Linux checkout with zip installed. It builds the tarball, tests it in a temporary project, bundles the portable CLI with third-party notices, then generates Homebrew and Scoop metadata and SHA-256 checksums under `dist/channels`. Run `npm run smoke:cli -- --live` for a registry scan and guarded install in a temporary project. These commands do not publish. Use a new version for changed archives and retain older release files on the distribution branch.

## Deploy with Vercel and Render

The repository contains `vercel.json` and `render.yaml` for deployment. Vercel serves the built web app and forwards `/api/*` requests to Render. Render runs the API and uses a persistent disk for the database, uploaded archives, and analysis workspaces.

1. Create the API service from the Render Blueprint in `render.yaml`.
2. Confirm its service URL matches the destination in `vercel.json`. If the URL differs, update that destination before deploying the web app.
3. Import the repository into Vercel with the repository root as the project root. The Vercel config supplies the build and output settings.
4. Check `/api/health` through the deployed Vercel site after both services are live.

The Render deployment sets `VAJRA_MODEL=none`. Production therefore runs deterministic checks without Ollama or Qwen; local runs still default to Qwen. The Render Blueprint uses a paid Starter service and a 1 GB persistent disk. See [Render's persistent disk documentation](https://render.com/docs/disks) for current requirements and limitations.

Vajra does not currently have built-in user sign-in or API access control. Treat a deployment as a private demo unless an access-control layer is enabled. Protecting the Vercel website alone does not prevent direct requests to the Render API URL. Do not use the deployment for sensitive data or expose it publicly without addressing this.

## Limitations and interpretation

- A SHA-256 mismatch means two files differ. It does not establish why they differ or whether a change is malicious.
- A clean comparison only describes the selected package and selected source revision. It is not a general safety guarantee.
- Source metadata and repository links are not authenticated provenance. Automatic source resolution can be tentative or unresolved.
- Static rules find selected code patterns. They do not prove that a call runs, what data reaches it, or the author's intent. Obfuscation, unsupported languages, computed behavior, and generated transformations may be missed.
- The model explains selected findings. It is not the source of truth for file hashes or evidence, and semantic explanations can still be wrong.
- Large, binary, or unsupported files may be partially inspected or skipped. Read coverage and limitations before interpreting a report.
- Synthetic fixtures demonstrate expected behavior. The small evaluation set is not a broad malware-detection accuracy benchmark.
- The watchlist monitor runs when invoked. It needs an external scheduler for recurring checks.

## More project notes

- [Team PRD](https://github.com/Rudra-choudhary/VAJRA/blob/codex/cli-guard/docs/VAJRA_TEAM_PRD.md)
- [Design notes](https://github.com/Rudra-choudhary/VAJRA/blob/codex/cli-guard/docs/DESIGN.md)
- [Engine notes](https://github.com/Rudra-choudhary/VAJRA/blob/codex/cli-guard/packages/engine/README.md)
- [Shared contracts and adapter guidance](https://github.com/Rudra-choudhary/VAJRA/blob/codex/cli-guard/packages/contracts/README.md)
- [Project roadmap](https://github.com/Rudra-choudhary/VAJRA/blob/codex/cli-guard/docs/ROADMAP.md)
- [Hackathon summary](https://github.com/Rudra-choudhary/VAJRA/blob/codex/cli-guard/docs/HACKATHON.md)


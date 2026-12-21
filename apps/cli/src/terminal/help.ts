const reviewOptions = `  --fresh         Bypass saved results and refresh the cache.
  --core          Run rules only. Skip model discovery and inference.
  --require-ai    Stop if AI review is unavailable. Incompatible with --core.
  --details       Expand findings, source evidence and model explanations.`;

const api =
  "Requires the Vajra API. VAJRA_API_URL defaults to http://127.0.0.1:3000.";
const commands = {
  cache: {
    usage: "cache <status|clear>",
    description: "Inspect or remove cached reviews",
    text: "Passing reviews expire after 24 hours. Run vajra cache clear to remove them. Use --fresh on scan or install to force a new review.",
  },
  scripts: {
    usage: "scripts <list|approve|trusted|revoke> [package]",
    description: "Manage project-specific build approvals",
    text: `vajra scripts list              Show installed dependency hooks
vajra scripts approve name@version   Trust for future guarded installs
vajra scripts trusted           List approvals for this project
vajra scripts revoke name       Remove approvals for this package

After approval run vajra install to rebuild from reviewed archives.
Only macOS sandboxed hooks can run. Network access is disabled.
Use vajra install --ignore-scripts to skip even trusted hooks.`,
  },
  scan: {
    usage: "scan [package ...] [options]",
    description: "Review npm releases without installing them",
    text: `With no packages, read the current package-lock.json (v2 or newer).
Named packages resolve separately from your project. Each review includes
transitive dependencies. Registry and source access are required.

Options
${reviewOptions}
  --json          Write JSON to stdout. Incompatible with --details.

Examples
  vajra scan
  vajra scan is-number@7.0.0 --core
  vajra scan axios lodash --details
  vajra scan --json > review.json`,
  },
  install: {
    usage: "install [package ...] [options]",
    description: "Review the dependency tree before installing",
    text: `Alias: vajra i
Run in a standalone npm project. With no package argument, a lockfile is
required. A blocked or incomplete review stops the install. On success,
Vajra replaces package.json, package-lock.json and node_modules with the
staged result. Local edits in node_modules are lost. Only approved dependency hooks may run.

Options
${reviewOptions}
  --ignore-scripts  Skip all hooks, including trusted ones.
  -D, --save-dev  Add development dependencies.
  -E, --save-exact  Save exact versions.
  -S, --save      Save dependencies to the manifest (default).

Examples
  vajra install is-number@7.0.0
  vajra i -D -E vitest
  vajra install --require-ai`,
  },
  explain: {
    usage: "explain <file> [--core]",
    description: "Explain one saved JSON report without rescanning",
    text: "Run vajra explain review.json with local Ollama on 127.0.0.1:11434. Only counts and predefined labels are sent. Select an installed model with VAJRA_MODEL. --core skips inference. Exit codes follow the original review.",
  },
  report: {
    usage: "report <file> [--details]",
    description: "Read a saved review offline",
    text: `Accepts a scan JSON array or a single Vajra report. Use --details to show
all evidence. No network requests or installs are made.

Examples
  vajra scan axios --json > review.json
  vajra report review.json --details`,
  },
  doctor: {
    usage: "doctor",
    description: "Check npm and optional model availability",
    text: `Checks npm and the Ollama model list without running inference.
Missing AI leaves Core available. Run vajra setup for configuration help.`,
  },
  setup: {
    usage: "setup",
    description: "Show AI setup instructions and check availability",
    text: `Core requires Node and npm. For optional AI, start Ollama and run
  ollama pull qwen3.5:latest
  vajra doctor
This command does not install software or change your shell.`,
  },
  "shell-init": {
    usage: "shell-init [powershell]",
    description: "Print the Bash, Zsh or Windows PowerShell npm wrapper",
    text: `Enable in the current shell
  eval "$(vajra shell-init)"

On Windows PowerShell run
  vajra.cmd shell-init powershell | Out-String | Invoke-Expression
Disable with Remove-Item Function:npm.

This intercepts npm install and npm i when the verb comes first.
Other npm commands pass through. It does not cover other shells or IDEs.

Disable in the current shell
  unset -f npm`,
  },
  analyze: {
    usage: "analyze <artifact> [source]",
    description: "Analyze one release or archive through the API",
    text: `${api}
Choose one artifact
  --name NAME --version VERSION    Exact npm release
  --package FILE                   Local npm archive uploaded to the API

Choose at most one source, or let Vajra resolve it
  --source FILE                    Upload a source archive
  --repository URL --commit SHA    GitHub HTTPS URL and full commit hash

Examples
  vajra analyze --name is-number --version 7.0.0
  vajra analyze --package package.tgz --source source.tar.gz`,
  },
  watch: {
    usage: "watch <add|list|remove>",
    description: "Manage the API watchlist",
    text: `${api}

  vajra watch add axios
  vajra watch list
  vajra watch remove <id>

Use the entry ID from watch list to remove a package.`,
  },
  monitor: {
    usage: "monitor --once",
    description: "Check watched packages once through the API",
    text: `${api}
Run vajra watch add <name> first. Use vajra monitor --once to check for
new releases. This runs one check and does not schedule recurring checks.`,
  },
  help: {
    usage: "help [command]",
    description: "Read the full guide or a command reference",
    text: `  vajra -h               Commands only
  vajra --help           Full guide
  vajra help scan        Scan reference
  vajra install --help   Install reference`,
  },
};
const entries = Object.values(commands);
const short = entries.map((c) => "  vajra " + c.usage).join("\n");
const codes = `Review exit codes (scan, install, report)
  0   Completed without a blocking finding. Review any advisories.
  1   Suspicious or high-severity finding. Installation blocked.
  2   Error or incomplete review, even if other findings also blocked.`;
const full = `VAJRA  /  Review npm packages before installation

Usage
  vajra <command> [options]

Commands
${entries.map((c) => "  " + c.usage.split(" ")[0]!.padEnd(14) + c.description).join("\n")}

Quick start
  vajra doctor
  vajra scan is-number@7.0.0 --core
  vajra scan --json > review.json
  vajra report review.json --details
  vajra install axios

Scan and install options
${reviewOptions}
  --json          Scan only. Write JSON instead of a terminal report.
  -D, -E, -S      Install only. Save as dev, save exact or save normally.
  -h, --help      Show brief usage or detailed command help.

Package inputs
  Use public npm names, scoped names, tags or simple version ranges.
  With no names, scan reads the lockfile. Install reviews the project
  and replaces node_modules on success with optional sandboxed build hooks.
  Run vajra i as a shortcut for vajra install.

Configuration
  VAJRA_MODEL       Ollama model (auto: qwen3.5:latest then gemma4:e4b, none for Core)
  VAJRA_OLLAMA_URL  Ollama endpoint (http://127.0.0.1:11434)
  VAJRA_API_URL     Server for analyze, watch and monitor (localhost:3000)
  NO_COLOR          Disable terminal colors

Core runs automatically when AI is unavailable. Configured model endpoints
receive package evidence. A passing result cannot guarantee safety.

${codes}

Run vajra -h for commands only or vajra help <command> for examples.`;

export function helpFor(
  command: string | undefined,
  args: string[],
): string | undefined {
  if (!command || command === "-h") return short;
  if (command === "--help") return full;
  const brief = args.includes("-h");
  if (command !== "help" && !brief && !args.includes("--help")) return;
  const topic = command === "help" ? args[0] : command;
  if (!topic) return full;
  if (topic === "-h") return short;
  const key = topic === "i" ? "install" : topic === "--help" ? "help" : topic;
  if (!Object.hasOwn(commands, key))
    throw Error("Unknown command " + topic + ". Run vajra -h for commands.");
  const spec = commands[key as keyof typeof commands];
  const usage = "Usage: vajra " + spec.usage;
  if (brief) return usage;
  return [
    usage,
    spec.description + ".",
    spec.text,
    ...(["scan", "install", "report", "explain"].includes(key) ? [codes] : []),
  ].join("\n\n");
}

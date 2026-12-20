import { dirname, join } from "node:path";
// Avoid cmd.exe interpretation of package arguments on Windows.
export function npmCommand(platform = process.platform): [string, ...string[]] {
  return platform === "win32"
    ? [
        process.execPath,
        join(
          dirname(process.execPath),
          "node_modules",
          "npm",
          "bin",
          "npm-cli.js",
        ),
      ]
    : ["npm"];
}

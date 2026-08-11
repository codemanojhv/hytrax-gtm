import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const checks = [
  ["node", ["--version"], false],
  ["pnpm", ["--version"], false],
  ["python", ["--version"], false],
  ["uv", ["--version"], false],
  ["wrangler", ["--version"], false],
  ["docker", ["--version"], true],
  ["terraform", ["version"], true],
];

let optionalMissing = 0;
for (const [command, args, optional] of checks) {
  try {
    const executable =
      command === "wrangler"
        ? resolve(
            "node_modules",
            ".bin",
            process.platform === "win32" ? "wrangler.cmd" : "wrangler",
          )
        : process.platform === "win32" && command === "pnpm"
          ? "pnpm.cmd"
          : command;
    if (command === "wrangler" && !existsSync(executable))
      throw new Error("local Wrangler binary is missing");
    const commandArgs =
      process.platform === "win32" && executable.endsWith(".cmd")
        ? ["/d", "/s", "/c", executable, ...args]
        : args;
    const commandName =
      process.platform === "win32" && executable.endsWith(".cmd")
        ? (process.env.ComSpec ?? "cmd.exe")
        : executable;
    const output = execFileSync(commandName, commandArgs, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
    console.log(`OK   ${command}: ${output.split("\n")[0]}`);
  } catch {
    if (optional) {
      optionalMissing += 1;
      console.log(
        `INFO ${command}: not installed (optional for the local slice)`,
      );
    } else {
      console.error(`FAIL ${command}: not available`);
      process.exitCode = 1;
    }
  }
}

if (optionalMissing > 0) {
  console.log(
    `\n${optionalMissing} optional deployment tool(s) are missing; local Worker/API tests do not require them.`,
  );
}

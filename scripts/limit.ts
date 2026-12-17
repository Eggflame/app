import { spawn } from "node:child_process";
import { realpathSync } from "node:fs";
import {
  acquireMemory,
  ESTIMATES,
  type HeavyRun,
  lowPriority,
} from "../tests/setup/memory-limit";

export const runFor = (name: string, args: string[]): HeavyRun => {
  if (name !== "integration") return name as HeavyRun;
  const paths = args.filter((arg) => arg.startsWith("tests/integration"));
  if (paths.length === 0) return "integration";
  if (paths.length === 1 && paths[0].endsWith(".ts")) return "integration-file";
  return "integration-folder";
};

const main = async () => {
  const [name, command, ...args] = process.argv.slice(2);
  if (!(name in ESTIMATES)) {
    console.error(
      `usage: tsx scripts/limit.ts <${Object.keys(ESTIMATES).join("|")}> <command> [args...]`,
    );
    process.exit(2);
  }
  const run = runFor(name, args);
  const release = await acquireMemory(ESTIMATES[run], {
    onWait: (message) => console.error(`[limit] ${run}: ${message}`),
  });
  process.on("exit", release);
  const [bin, argv] = lowPriority(command, args);
  const child = spawn(bin, argv, { stdio: "inherit" });
  process.on("SIGINT", () => {});
  for (const signal of ["SIGTERM", "SIGHUP"] as const) {
    process.on(signal, () => child.kill(signal));
  }
  child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
};

if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === realpathSync(import.meta.filename)
)
  void main();

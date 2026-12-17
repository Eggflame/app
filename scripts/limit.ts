import { spawn } from "node:child_process";
import {
  acquireMemory,
  ESTIMATES,
  type HeavyRun,
  lowPriority,
} from "../tests/setup/memory-limit";

const [run, command, ...args] = process.argv.slice(2);
if (!(run in ESTIMATES) || !command) {
  console.error(
    `usage: tsx scripts/limit.ts <${Object.keys(ESTIMATES).join("|")}> <command> [args...]`,
  );
  process.exit(2);
}

const main = async () => {
  const release = await acquireMemory(ESTIMATES[run as HeavyRun], {
    onWait: (message) => console.error(`[limit] ${run}: ${message}`),
  });
  process.on("exit", release);
  const [bin, argv] =
    run === "verify" ? [command, args] : lowPriority(command, args);
  const child = spawn(bin, argv, { stdio: "inherit" });
  process.on("SIGINT", () => {});
  for (const signal of ["SIGTERM", "SIGHUP"] as const) {
    process.on(signal, () => child.kill(signal));
  }
  child.on("error", (error) => {
    console.error(`[limit] could not start ${command}: ${error.message}`);
    process.exit(1);
  });
  child.on("exit", (code, signal) => process.exit(code ?? (signal ? 1 : 0)));
};

void main();

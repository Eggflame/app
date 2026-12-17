import { spawn } from "node:child_process";
import { answers } from "../tests/sandbox/process";
import {
  acquireMemory,
  ESTIMATES,
  type HeavyRun,
  lowPriority,
  settleWhenReady,
} from "../tests/setup/memory-limit";
import { stackFor, WORKERS } from "../tests/setup/sandbox";

const [run, command, ...args] = process.argv.slice(2);
if (!(run in ESTIMATES) || !command) {
  console.error(
    `usage: tsx scripts/limit.ts <${Object.keys(ESTIMATES).join("|")}> <command> [args...]`,
  );
  process.exit(2);
}

const serverAnswers = async () =>
  (
    await Promise.all(
      Array.from({ length: WORKERS }, (_, index) =>
        answers(`${stackFor(index).appUrl}/login`),
      ),
    )
  ).every(Boolean);

const main = async () => {
  const claim = await acquireMemory(ESTIMATES[run as HeavyRun], {
    onWait: (message) => console.error(`[limit] ${run}: ${message}`),
    onStart: (message) => console.error(`[limit] ${run}: ${message}`),
  });
  process.on("exit", claim.release);
  const child = spawn(...lowPriority(command, args), { stdio: "inherit" });
  if (run === "e2e-ui") void settleWhenReady(claim, serverAnswers);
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

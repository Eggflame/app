import "dotenv/config";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readContractKey } from "./guard";

try {
  readContractKey();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

const runId = `${Date.now()}-${randomBytes(3).toString("hex")}`;
console.info(`Stripe contract run ${runId}`);

const result = spawnSync(
  "pnpm",
  [
    "exec",
    "vitest",
    "run",
    "--config",
    "vitest.contract.config.ts",
    ...process.argv.slice(2),
  ],
  { stdio: "inherit", env: { ...process.env, CONTRACT_RUN_ID: runId } },
);

process.exit(result.status ?? 1);

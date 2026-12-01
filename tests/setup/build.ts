import { spawnSync } from "node:child_process";
import { sandboxEnv } from "./sandbox";

const { status } = spawnSync("pnpm", ["exec", "next", "build"], {
  env: { ...process.env, ...sandboxEnv },
  stdio: "inherit",
});

process.exit(status ?? 1);

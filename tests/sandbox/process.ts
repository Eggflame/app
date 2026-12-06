import { type SpawnOptions, spawn } from "node:child_process";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { seedProcessEnv } from "./env";
import { ROOT_DIR } from "./paths";

export const run = (command: string, args: string[], options: SpawnOptions) =>
  new Promise<void>((resolve, reject) => {
    const child = spawn(command, args, { stdio: "inherit", ...options });
    child.on("error", reject);
    child.on("exit", (code) =>
      code === 0
        ? resolve()
        : reject(new Error(`${command} ${args.join(" ")} exited with ${code}`)),
    );
  });

export const answers = async (url: string) => {
  try {
    const response = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(60_000),
    });
    return response.status === 200;
  } catch {
    return false;
  }
};

export const waitUntilAnswers = async (url: string, timeoutMs: number) => {
  const deadline = performance.now() + timeoutMs;
  while (performance.now() < deadline) {
    if (await answers(url)) return;
    await delay(100);
  }
  throw new Error(`${url} did not answer within ${timeoutMs / 1000} s`);
};

export const runTsx = (script: string, args: string[], options: SpawnOptions) =>
  run(
    process.execPath,
    ["--import", "tsx", path.join(ROOT_DIR, script), ...args],
    { cwd: ROOT_DIR, ...options },
  );

export const seedScenario = (scenario: string) =>
  runTsx("tests/sandbox/seed.ts", [scenario], { env: seedProcessEnv });

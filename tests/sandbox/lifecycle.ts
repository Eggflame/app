import { spawn } from "node:child_process";
import { mkdirSync, openSync } from "node:fs";
import { readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import {
  grantMemory,
  lowPriority,
  waitsForMemory,
} from "../setup/memory-limit";
import { touchActivity } from "./activity";
import { lockHolder } from "./e2e-lock";
import { sourceFingerprint } from "./fingerprint";
import {
  DEMO_FILE,
  E2E_PID_FILE,
  LOG_FILE,
  PID_FILE,
  ROOT_DIR,
  SANDBOX_DIR,
  STATE_FILE,
} from "./paths";
import { answers } from "./process";

export type Mode = "build" | "dev";

const START_TIMEOUT_MS = 10 * 60_000;
const BOOT_GRACE_MS = 30_000;
const STOP_TIMEOUT_MS = 10_000;

const demoSchema = z.object({ baseUrl: z.string() });

const stateSchema = z.object({
  mode: z.enum(["build", "dev"]),
  keys: z.boolean().optional(),
  fingerprint: z.string().optional(),
  generation: z.number(),
  ready: z.boolean(),
});

export type DaemonState = z.infer<typeof stateSchema>;

const readJson = async (file: string) => {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch {
    return undefined;
  }
};

const readState = async () => {
  const state = stateSchema.safeParse(await readJson(STATE_FILE));
  return state.success ? state.data : undefined;
};

export const writeState = async (state: DaemonState) => {
  const draft = `${STATE_FILE}.${process.pid}`;
  await writeFile(draft, JSON.stringify(state));
  await rename(draft, STATE_FILE);
};

export const runningDemo = async () => {
  const demo = demoSchema.safeParse(await readJson(DEMO_FILE));
  if (!demo.success) return undefined;
  if (!(await answers(`${demo.data.baseUrl}/login`))) return undefined;
  return readFile(DEMO_FILE, "utf8");
};

const readPid = async (file = PID_FILE) => {
  try {
    return Number.parseInt(await readFile(file, "utf8"), 10);
  } catch {
    return undefined;
  }
};

const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const ageOf = async (file: string) => {
  try {
    return Date.now() - (await stat(file)).mtimeMs;
  } catch {
    return 0;
  }
};

const livePid = async () => {
  const pid = await readPid();
  return pid && isAlive(pid) ? pid : undefined;
};

/** The e2e run of this worktree whose workers use the sandbox's build. */
export const e2eRunPid = async () => lockHolder(E2E_PID_FILE);

// A rebuild or restart under a running e2e suite would pull the build and the
// proxy from under its workers, so it waits for the run to end.
const waitForE2eRun = async () => {
  let waiting = false;
  while (await e2eRunPid()) {
    if (!waiting) console.error("[sandbox] waiting for the e2e run to end");
    waiting = true;
    await delay(1_000);
  }
};

const restart = async () => {
  await waitForE2eRun();
  await stop();
};

const removeStateFiles = () =>
  Promise.all(
    [DEMO_FILE, PID_FILE, STATE_FILE].map((file) => rm(file, { force: true })),
  );

const spawnDaemon = async (mode: Mode, keys: boolean) => {
  mkdirSync(SANDBOX_DIR, { recursive: true });
  const logFd = openSync(LOG_FILE, "w");
  const daemon = spawn(
    ...lowPriority(process.execPath, [
      "--import",
      "tsx",
      path.join(ROOT_DIR, "tests/sandbox/daemon.ts"),
    ]),
    {
      cwd: ROOT_DIR,
      detached: true,
      env: {
        ...process.env,
        SANDBOX_MODE: mode,
        SANDBOX_KEYS: keys ? "1" : "",
      },
      stdio: ["ignore", logFd, logFd],
    },
  );
  daemon.unref();
  if (!daemon.pid) throw new Error("could not spawn the sandbox daemon");
  await writeFile(PID_FILE, String(daemon.pid));
  return daemon.pid;
};

const waitUntilReady = async (pid: number, afterGeneration: number) => {
  let deadline = Date.now() + START_TIMEOUT_MS;
  let waiting = false;
  while (Date.now() < deadline) {
    if (!isAlive(pid)) {
      throw new Error(`the sandbox daemon exited, see ${LOG_FILE}`);
    }
    if (!waitsForMemory(pid)) {
      waiting = false;
    } else if (!waiting) {
      waiting = true;
      console.error(
        grantMemory(pid)
          ? "[sandbox] this run holds memory and waits for the sandbox, so the sandbox starts now"
          : "[sandbox] waiting for free memory",
      );
    }
    if (waiting) deadline = Date.now() + START_TIMEOUT_MS;
    const state = await readState();
    if (state?.ready && state.generation > afterGeneration) {
      const demo = await runningDemo();
      if (demo) return demo;
    }
    await delay(200);
  }
  throw new Error(`the sandbox did not get ready in time, see ${LOG_FILE}`);
};

export const stop = async () => {
  const pid = await readPid();
  if (pid && isAlive(pid)) {
    process.kill(pid, "SIGTERM");
    const deadline = Date.now() + STOP_TIMEOUT_MS;
    while (isAlive(-pid) && Date.now() < deadline) {
      await delay(200);
    }
    if (isAlive(-pid)) process.kill(-pid, "SIGKILL");
  }
  await removeStateFiles();
  return pid ? "stopped" : "not running";
};

/** `exact` restarts a `next dev` sandbox in build mode, as e2e needs. */
export const start = async (mode: Mode, keys?: boolean, exact = false) => {
  await touchActivity();
  let pid = await livePid();
  const state = await readState();

  if (pid && !state && (await ageOf(PID_FILE)) > BOOT_GRACE_MS) {
    console.error("[sandbox] restarting a sandbox from older code");
    await restart();
    pid = undefined;
  }

  if (pid && mode === "dev" && state?.mode === "build") {
    console.error("[sandbox] switching to next dev");
    await restart();
    pid = undefined;
  }

  if (pid && exact && mode === "build" && state?.mode === "dev") {
    console.error("[sandbox] switching to next build + next start");
    await stop();
    pid = undefined;
  }

  if (pid && keys !== undefined && Boolean(state?.keys) !== keys) {
    console.error(
      `[sandbox] restarting ${keys ? "with" : "without"} the keys from .env.local`,
    );
    await restart();
    pid = undefined;
  }

  if (!pid) {
    await removeStateFiles();
    console.error(
      `[sandbox] booting (${mode === "dev" ? "next dev" : "next build + next start"}), log at ${LOG_FILE}`,
    );
    pid = await spawnDaemon(mode, keys ?? false);
  }

  let afterGeneration = 0;
  for (;;) {
    const demo = await waitUntilReady(pid, afterGeneration);
    const ready = await readState();
    if (
      ready?.mode !== "build" ||
      ready.fingerprint === sourceFingerprint(ROOT_DIR)
    ) {
      return demo;
    }
    await waitForE2eRun();
    console.error("[sandbox] the code changed, rebuilding");
    afterGeneration = ready.generation;
    process.kill(pid, "SIGUSR2");
  }
};

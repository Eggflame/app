import { spawn } from "node:child_process";
import { mkdirSync, openSync } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { ownsSlot, slotsFull } from "../setup/slots";
import { open } from "./open";
import { DEMO_FILE, LOG_FILE, PID_FILE, ROOT_DIR, SANDBOX_DIR } from "./paths";
import { answers, seedScenario } from "./process";

const START_TIMEOUT_MS = 5 * 60_000;
const STOP_TIMEOUT_MS = 10_000;

const demoSchema = z.object({ baseUrl: z.string() });

const readDemo = async () => {
  try {
    return await readFile(DEMO_FILE, "utf8");
  } catch {
    return undefined;
  }
};

const runningDemo = async () => {
  const demo = await readDemo();
  if (!demo) return undefined;
  const { baseUrl } = demoSchema.parse(JSON.parse(demo));
  return (await answers(`${baseUrl}/login`)) ? demo : undefined;
};

const readPid = async () => {
  try {
    return Number.parseInt(await readFile(PID_FILE, "utf8"), 10);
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

const removeStateFiles = () =>
  Promise.all([rm(DEMO_FILE, { force: true }), rm(PID_FILE, { force: true })]);

const spawnDaemon = async () => {
  mkdirSync(SANDBOX_DIR, { recursive: true });
  const logFd = openSync(LOG_FILE, "w");
  const daemon = spawn(
    process.execPath,
    ["--import", "tsx", path.join(ROOT_DIR, "tests/sandbox/daemon.ts")],
    { cwd: ROOT_DIR, detached: true, stdio: ["ignore", logFd, logFd] },
  );
  daemon.unref();
  if (!daemon.pid) throw new Error("could not spawn the sandbox daemon");
  await writeFile(PID_FILE, String(daemon.pid));
  return daemon.pid;
};

const start = async () => {
  const running = await runningDemo();
  if (running) return running;

  let pid = await readPid();
  if (!pid || !isAlive(pid)) {
    await removeStateFiles();
    console.error(`[sandbox] booting, log at ${LOG_FILE}`);
    pid = await spawnDaemon();
  }

  let deadline = Date.now() + START_TIMEOUT_MS;
  let waiting = false;
  while (Date.now() < deadline) {
    if (!isAlive(pid)) {
      throw new Error(`the sandbox daemon exited, see ${LOG_FILE}`);
    }
    if (!ownsSlot(pid) && slotsFull()) {
      if (!waiting) console.error("[sandbox] waiting for a free sandbox slot");
      waiting = true;
      deadline = Date.now() + START_TIMEOUT_MS;
    }
    const demo = await runningDemo();
    if (demo) return demo;
    await delay(100);
  }
  throw new Error(`the sandbox did not get ready in time, see ${LOG_FILE}`);
};

const stop = async () => {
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

const status = async () => {
  const demo = await runningDemo();
  if (demo) return demo;
  process.exitCode = 1;
  return "not running";
};

const reset = async ([scenario = "default"]: string[]) => {
  if (!(await runningDemo())) {
    throw new Error("the sandbox is not running, run `pnpm sandbox start`");
  }
  await seedScenario(scenario);
  return readFile(DEMO_FILE, "utf8");
};

const commands: Record<string, (args: string[]) => Promise<string>> = {
  start,
  stop,
  status,
  reset,
  open,
};

const [name, ...args] = process.argv.slice(2);
const command = name ? commands[name] : undefined;

if (!command) {
  console.error(
    "usage: pnpm sandbox <start|stop|status|reset [scenario]|open <route> [--persona <name>]>",
  );
  process.exit(1);
}

command(args)
  .then((output) => console.log(output.trimEnd()))
  .catch((error: unknown) => {
    console.error(
      `[sandbox] ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exit(1);
  });

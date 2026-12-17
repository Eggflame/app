import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { freemem, platform, tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const GB = 1024 ** 3;

export const ESTIMATES = {
  verify: 2.7 * GB,
  "integration-file": 0.9 * GB,
  "integration-folder": 2.6 * GB,
  integration: 3.4 * GB,
  e2e: 4.3 * GB,
  sandbox: 3.6 * GB,
  "shots-states": 7.8 * GB,
} as const;

export type HeavyRun = keyof typeof ESTIMATES;

export const RESERVE = 4 * GB;
export const HELD_ENV = "EGGFLAME_MEMORY_LIMIT_HELD";
const DIR = path.join(tmpdir(), "eggflame-memory-limit");
const LOCK_STALE_MS = 10_000;
const TASKPOLICY = "/usr/sbin/taskpolicy";

type Entry = { pid: number; estimate: number; since: number };

export type LimitOptions = {
  dir?: string;
  pid?: number;
  pollMs?: number;
  reserve?: number;
  env?: NodeJS.ProcessEnv;
  freeMemory?: () => number;
  treeRss?: (pid: number) => number;
  onWait?: (message: string) => void;
};

export const parseVmStat = (output: string) => {
  const pageSize = Number(/page size of (\d+) bytes/.exec(output)?.[1]);
  const pages = (label: string) =>
    Number(new RegExp(`Pages ${label}:\\s+(\\d+)`).exec(output)?.[1] ?? 0);
  return (pages("free") + pages("inactive") + pages("speculative")) * pageSize;
};

export const freeMemory = () => {
  if (platform() === "darwin") {
    return parseVmStat(execFileSync("vm_stat", { encoding: "utf8" }));
  }
  try {
    const available = /MemAvailable:\s+(\d+) kB/.exec(
      readFileSync("/proc/meminfo", "utf8"),
    )?.[1];
    if (available) return Number(available) * 1024;
  } catch {}
  return freemem();
};

export const sumTreeRss = (psOutput: string, root: number) => {
  const children = new Map<number, number[]>();
  const rss = new Map<number, number>();
  for (const line of psOutput.split("\n")) {
    const [pid, ppid, kb] = line.trim().split(/\s+/).map(Number);
    if (!pid || Number.isNaN(kb)) continue;
    rss.set(pid, kb * 1024);
    children.set(ppid, [...(children.get(ppid) ?? []), pid]);
  }
  let total = 0;
  const queue = [root];
  for (let pid = queue.pop(); pid !== undefined; pid = queue.pop()) {
    total += rss.get(pid) ?? 0;
    queue.push(...(children.get(pid) ?? []));
  }
  return total;
};

export const treeRss = (pid: number) => {
  try {
    const output = execFileSync("ps", ["-A", "-o", "pid=,ppid=,rss="], {
      encoding: "utf8",
    });
    return sumTreeRss(output, pid);
  } catch {
    return 0;
  }
};

const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
};

const runFile = (dir: string, pid: number) => path.join(dir, `${pid}.run`);
const waitFile = (dir: string, pid: number) => path.join(dir, `${pid}.wait`);

const readEntries = (dir: string, suffix: ".run" | ".wait") =>
  readdirSync(dir)
    .filter((name) => name.endsWith(suffix))
    .flatMap((name): Entry[] => {
      const file = path.join(dir, name);
      try {
        const entry = JSON.parse(readFileSync(file, "utf8")) as Entry;
        if (isAlive(entry.pid)) return [entry];
      } catch {}
      rmSync(file, { force: true });
      return [];
    });

const withLock = <T>(dir: string, action: () => T) => {
  const lock = path.join(dir, "admit.lock");
  try {
    mkdirSync(lock);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    const held = statSync(lock, { throwIfNoEntry: false });
    if (held && Date.now() - held.mtimeMs > LOCK_STALE_MS) {
      rmSync(lock, { recursive: true, force: true });
    }
    return undefined;
  }
  try {
    return action();
  } finally {
    rmSync(lock, { recursive: true, force: true });
  }
};

const ADMITTED = Symbol("admitted");

const gb = (bytes: number) => `${(bytes / GB).toFixed(1)} GB`;

export const holdsMemory = (pid: number, { dir = DIR }: LimitOptions = {}) =>
  existsSync(runFile(dir, pid));

export const waitsForMemory = (pid: number, { dir = DIR }: LimitOptions = {}) =>
  existsSync(waitFile(dir, pid)) && isAlive(pid);

/**
 * Waits until free memory, less a reserve for macOS and the apps around it,
 * covers `estimate` and what the runs already admitted have yet to claim.
 * A run starts at once when no other run holds memory, so it never waits for
 * memory that only other programs use. Runs start in the order they asked.
 * In CI, and inside a run that holds memory already, it admits at once.
 */
export const acquireMemory = async (
  estimate: number,
  {
    dir = DIR,
    pid = process.pid,
    pollMs = 2_000,
    reserve = RESERVE,
    env = process.env,
    freeMemory: free = freeMemory,
    treeRss: rssOf = treeRss,
    onWait,
  }: LimitOptions = {},
) => {
  if (env.CI || env[HELD_ENV]) return () => {};
  mkdirSync(dir, { recursive: true });
  const entry: Entry = { pid, estimate, since: Date.now() };
  writeFileSync(waitFile(dir, pid), JSON.stringify(entry));

  const admit = () => {
    const first = readEntries(dir, ".wait").sort(
      (a, b) => a.since - b.since || a.pid - b.pid,
    )[0];
    if (first && first.pid !== pid) return "an earlier run is waiting";
    const others = readEntries(dir, ".run").filter((run) => run.pid !== pid);
    if (others.length > 0) {
      const pending = others.reduce(
        (sum, run) => sum + Math.max(0, run.estimate - rssOf(run.pid)),
        0,
      );
      const available = free() - reserve - pending;
      if (available < estimate) {
        return `needs ${gb(estimate)}, ${gb(Math.max(0, available))} free after a ${gb(reserve)} reserve and ${others.length} running heavy runs`;
      }
    }
    writeFileSync(runFile(dir, pid), JSON.stringify(entry));
    rmSync(waitFile(dir, pid), { force: true });
    return ADMITTED;
  };

  let waiting = false;
  for (;;) {
    const blocked = withLock(dir, admit);
    if (blocked === ADMITTED) break;
    if (!waiting && blocked) {
      onWait?.(`waiting for memory: ${blocked}`);
      waiting = true;
    }
    await delay(pollMs);
  }
  env[HELD_ENV] = String(pid);
  return () => {
    rmSync(runFile(dir, pid), { force: true });
    if (env[HELD_ENV] === String(pid)) delete env[HELD_ENV];
  };
};

export const lowPriority = (
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
): [string, string[]] =>
  platform() === "darwin" && !env.CI && existsSync(TASKPOLICY)
    ? [TASKPOLICY, ["-c", "utility", command, ...args]]
    : [command, args];

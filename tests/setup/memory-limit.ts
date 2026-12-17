import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  existsSync,
  linkSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  type Stats,
  statSync,
  writeFileSync,
} from "node:fs";
import { freemem, platform, totalmem } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const GB = 1024 ** 3;

export const ESTIMATES = {
  verify: 3.6 * GB,
  integration: 1.1 * GB,
  e2e: 5.4 * GB,
  "e2e-ui": 5.4 * GB,
  sandbox: 3.6 * GB,
  "shots-states": 7.8 * GB,
} as const;

export type HeavyRun = keyof typeof ESTIMATES;

export const RESERVE = 4 * GB;
export const HELD_ENV = "EGGFLAME_MEMORY_LIMIT_HELD";
export const LIMIT_DIR = "/tmp/eggflame-memory-limit";
const LOCK_STALE_MS = 10_000;
const NICE = "/usr/bin/nice";

type Entry = {
  pid: number;
  estimate: number;
  since: number;
  started?: string;
  settled?: boolean;
};

type Env = Record<string, string | undefined>;

export type LimitOptions = {
  dir?: string;
  pid?: number;
  pollMs?: number;
  reserve?: number;
  env?: Env;
  freeMemory?: () => number;
  totalMemory?: () => number;
  treeRss?: (pid: number) => number;
  startTime?: (pid: number) => string | undefined;
  onWait?: (message: string) => void;
};

export type Claim = {
  release: () => void;
  settle: () => void;
  unsettle: () => void;
};

export const parseVmStat = (output: string) => {
  const pageSize = Number(/page size of (\d+) bytes/.exec(output)?.[1]);
  const pages = (label: string) =>
    Number(new RegExp(`Pages ${label}:\\s+(\\d+)`).exec(output)?.[1]);
  return (pages("free") + pages("inactive") + pages("speculative")) * pageSize;
};

export const parseMemAvailable = (meminfo: string) =>
  Number(/MemAvailable:\s+(\d+) kB/.exec(meminfo)?.[1]) * 1024;

const reading = (read: () => number) => {
  try {
    const bytes = read();
    return Number.isFinite(bytes) && bytes > 0 ? bytes : undefined;
  } catch {
    return undefined;
  }
};

export const freeMemory = ({
  os = platform(),
  vmStat = () => execFileSync("/usr/bin/vm_stat", { encoding: "utf8" }),
  meminfo = () => readFileSync("/proc/meminfo", "utf8"),
  fallback = freemem,
}: {
  os?: NodeJS.Platform;
  vmStat?: () => string;
  meminfo?: () => string;
  fallback?: () => number;
} = {}) =>
  (os === "darwin"
    ? reading(() => parseVmStat(vmStat()))
    : reading(() => parseMemAvailable(meminfo()))) ?? fallback();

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
    const output = execFileSync("/bin/ps", ["-A", "-o", "pid=,ppid=,rss="], {
      encoding: "utf8",
    });
    return sumTreeRss(output, pid);
  } catch {
    return 0;
  }
};

export const processStart = (pid: number) => {
  try {
    const started = execFileSync(
      "/bin/ps",
      ["-o", "lstart=", "-p", String(pid)],
      { encoding: "utf8", env: { ...process.env, LC_ALL: "C" } },
    ).trim();
    return started || undefined;
  } catch {
    return undefined;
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

const lives = (entry: Entry, startTime: (pid: number) => string | undefined) =>
  isAlive(entry.pid) &&
  (entry.started === undefined ||
    (startTime(entry.pid) ?? entry.started) === entry.started);

const runFile = (dir: string, pid: number) => path.join(dir, `${pid}.run`);
const waitFile = (dir: string, pid: number) => path.join(dir, `${pid}.wait`);

const readEntries = (
  dir: string,
  suffix: ".run" | ".wait",
  startTime: (pid: number) => string | undefined,
) =>
  readdirSync(dir)
    .filter((name) => name.endsWith(suffix))
    .flatMap((name): Entry[] => {
      const file = path.join(dir, name);
      try {
        const entry = JSON.parse(readFileSync(file, "utf8")) as Entry;
        if (lives(entry, startTime)) return [entry];
      } catch {}
      rmSync(file, { force: true });
      return [];
    });

/**
 * Moves the lock aside before it deletes it, and puts it back when the lock
 * it moved is not the one judged stale, so it never deletes a fresh lock.
 */
export const clearStaleLock = (lock: string, seen: Stats) => {
  const grave = `${lock}.stale-${randomUUID()}`;
  try {
    renameSync(lock, grave);
  } catch {
    return;
  }
  const moved = statSync(grave);
  if (moved.ino !== seen.ino || moved.mtimeMs !== seen.mtimeMs) {
    try {
      linkSync(grave, lock);
    } catch {}
  }
  rmSync(grave, { recursive: true, force: true });
};

const withLock = <T>(dir: string, action: () => T) => {
  const lock = path.join(dir, "admit.lock");
  const token = randomUUID();
  try {
    writeFileSync(lock, token, { flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    const held = statSync(lock, { throwIfNoEntry: false });
    if (held && Date.now() - held.mtimeMs > LOCK_STALE_MS) {
      clearStaleLock(lock, held);
    }
    return undefined;
  }
  try {
    return action();
  } finally {
    try {
      if (readFileSync(lock, "utf8") === token) rmSync(lock, { force: true });
    } catch {}
  }
};

const ADMITTED = Symbol("admitted");

const gb = (bytes: number) => `${(bytes / GB).toFixed(1)} GB`;

export const waitsForMemory = (
  pid: number,
  { dir = LIMIT_DIR }: LimitOptions = {},
) => existsSync(waitFile(dir, pid)) && isAlive(pid);

export const inCI = (env: Env) => env.CI === "true";

const heldBy = (
  env: Env,
  dir: string,
  startTime: (pid: number) => string | undefined,
) => {
  const pid = Number(env[HELD_ENV]);
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    const entry = JSON.parse(readFileSync(runFile(dir, pid), "utf8")) as Entry;
    return entry.pid === pid && lives(entry, startTime);
  } catch {
    return false;
  }
};

const PASS_THROUGH: Claim = {
  release: () => {},
  settle: () => {},
  unsettle: () => {},
};

/**
 * Waits until free memory, less a reserve for macOS and the apps around it,
 * covers `estimate` and what the runs already admitted have yet to claim.
 * No run needs more than the machine can ever free: its total less twice the
 * reserve. Runs start in the order they asked. A holder settles its claim
 * once its processes use the memory: it stays visible but adds no pending
 * memory. In CI, and inside a run that holds memory already, it admits at
 * once.
 */
export const acquireMemory = async (
  estimate: number,
  {
    dir = LIMIT_DIR,
    pid = process.pid,
    pollMs = 2_000,
    reserve = RESERVE,
    env = process.env,
    freeMemory: free = freeMemory,
    totalMemory = totalmem,
    treeRss: rssOf = treeRss,
    startTime = processStart,
    onWait,
  }: LimitOptions = {},
): Promise<Claim> => {
  if (inCI(env) || heldBy(env, dir, startTime)) return PASS_THROUGH;
  mkdirSync(dir, { recursive: true });
  const entry: Entry = {
    pid,
    estimate,
    since: Date.now(),
    started: startTime(pid),
  };
  writeFileSync(waitFile(dir, pid), JSON.stringify(entry));
  const need = Math.min(estimate, totalMemory() - 2 * reserve);

  const admit = () => {
    const first = readEntries(dir, ".wait", startTime).sort(
      (a, b) => a.since - b.since || a.pid - b.pid,
    )[0];
    if (first && first.pid !== pid) return "an earlier run is waiting";
    const others = readEntries(dir, ".run", startTime).filter(
      (run) => run.pid !== pid,
    );
    const pending = others.reduce(
      (sum, run) =>
        sum + (run.settled ? 0 : Math.max(0, run.estimate - rssOf(run.pid))),
      0,
    );
    const available = free() - reserve - pending;
    if (!(available >= need)) {
      return `needs ${gb(need)}, ${gb(Math.max(0, available) || 0)} free after a ${gb(reserve)} reserve and ${others.length} heavy run(s) already running`;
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
  const mark = (settled: boolean) => {
    if (existsSync(runFile(dir, pid))) {
      writeFileSync(runFile(dir, pid), JSON.stringify({ ...entry, settled }));
    }
  };
  return {
    release: () => {
      rmSync(runFile(dir, pid), { force: true });
      if (env[HELD_ENV] === String(pid)) delete env[HELD_ENV];
    },
    settle: () => mark(true),
    unsettle: () => mark(false),
  };
};

export const settleWhenReady = async (
  claim: Claim,
  isReady: () => Promise<boolean>,
  pollMs = 2_000,
) => {
  while (!(await isReady().catch(() => false))) await delay(pollMs);
  claim.settle();
};

export const lowPriority = (
  command: string,
  args: string[],
  env: Env = process.env,
): [string, string[]] =>
  !inCI(env) && existsSync(NICE)
    ? [NICE, ["-n", "10", command, ...args]]
    : [command, args];

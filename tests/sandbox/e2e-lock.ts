import { spawnSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";

/**
 * The lock of the e2e run of one worktree: `<pid> <start time>`. The start
 * time tells a live run from a new process that got the pid of a killed one.
 * A file with only a pid, from older code, counts while that pid lives.
 */

export const startTimeOf = (pid: number): string | undefined => {
  const ps = spawnSync("ps", ["-o", "lstart=", "-p", String(pid)], {
    encoding: "utf8",
    env: { ...process.env, LC_ALL: "C" },
  });
  const start = ps.stdout?.trim();
  return ps.status === 0 && start ? start : undefined;
};

const read = (file: string) => {
  try {
    const [pid, ...start] = readFileSync(file, "utf8").trim().split(" ");
    const parsed = Number.parseInt(pid ?? "", 10);
    return Number.isNaN(parsed)
      ? undefined
      : { pid: parsed, start: start.join(" ") || undefined };
  } catch {
    return undefined;
  }
};

const isLive = ({ pid, start }: { pid: number; start?: string }) => {
  const actual = startTimeOf(pid);
  return actual !== undefined && (start === undefined || start === actual);
};

/** The pid of a live run that holds the lock, other than this process. */
export const lockHolder = (file: string): number | undefined => {
  const holder = read(file);
  return holder && holder.pid !== process.pid && isLive(holder)
    ? holder.pid
    : undefined;
};

/** Takes the lock, or throws when a live run holds it. */
export const acquireLock = (file: string) => {
  const content = `${process.pid} ${startTimeOf(process.pid) ?? ""}`.trim();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      writeFileSync(file, content, { flag: "wx" });
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
    const holder = read(file);
    if (holder?.pid === process.pid) return;
    if (holder && isLive(holder)) {
      throw new Error(`another e2e run (pid ${holder.pid}) uses this worktree`);
    }
    rmSync(file, { force: true });
  }
  throw new Error(`could not take the e2e lock ${file}`);
};

/** Removes the lock only when this process holds it. */
export const releaseLock = (file: string) => {
  if (read(file)?.pid === process.pid) rmSync(file, { force: true });
};

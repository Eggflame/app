import {
  linkSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";

export const SLOT_COUNT = 3;
const SLOT_DIR = path.join(tmpdir(), "eggflame-sandbox-slots");

type SlotOptions = {
  dir?: string;
  count?: number;
  pid?: number;
  pollMs?: number;
  onWait?: () => void;
};

const isAlive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
};

const ownerOf = (file: string) => {
  try {
    return Number.parseInt(readFileSync(file, "utf8"), 10);
  } catch {
    return undefined;
  }
};

const create = (file: string, pid: number) => {
  const draft = `${file}.${pid}`;
  writeFileSync(draft, String(pid));
  try {
    linkSync(draft, file);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
    throw error;
  } finally {
    rmSync(draft, { force: true });
  }
};

const take = (file: string, pid: number) => {
  if (create(file, pid)) return true;
  const owner = ownerOf(file);
  if (owner === undefined || isAlive(owner)) return false;
  rmSync(file, { force: true });
  return create(file, pid);
};

const slotFiles = (dir: string, count: number) =>
  Array.from({ length: count }, (_, index) => path.join(dir, String(index)));

export const ownsSlot = (
  pid: number,
  { dir = SLOT_DIR, count = SLOT_COUNT }: SlotOptions = {},
) => slotFiles(dir, count).some((file) => ownerOf(file) === pid);

export const acquireSlot = async ({
  dir = SLOT_DIR,
  count = SLOT_COUNT,
  pid = process.pid,
  pollMs = 2_000,
  onWait,
}: SlotOptions = {}) => {
  mkdirSync(dir, { recursive: true });
  let waiting = false;
  for (;;) {
    const file = slotFiles(dir, count).find((slot) => take(slot, pid));
    if (file) {
      return () => {
        if (ownerOf(file) === pid) rmSync(file, { force: true });
      };
    }
    if (!waiting) onWait?.();
    waiting = true;
    await delay(pollMs);
  }
};

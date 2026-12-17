import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { acquireLock, lockHolder, releaseLock, startTimeOf } from "./e2e-lock";

let dir: string;
let file: string;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "e2e-lock-"));
  file = path.join(dir, "e2e.pid");
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const deadPid = () => {
  const child = spawnSync(process.execPath, ["-e", "0"]);
  return child.pid;
};

const parentPid = process.ppid;

describe("the e2e lock", () => {
  it("is refused while a live run holds it, and the refusal keeps its file", () => {
    const live = `${parentPid} ${startTimeOf(parentPid)}`;
    writeFileSync(file, live);

    expect(() => acquireLock(file)).toThrow(`pid ${parentPid}`);
    releaseLock(file);

    expect(readFileSync(file, "utf8")).toBe(live);
    expect(lockHolder(file)).toBe(parentPid);
  });

  it("is taken over from a dead run", () => {
    writeFileSync(file, `${deadPid()} Thu Jan  1 00:00:00 2026`);

    acquireLock(file);

    expect(readFileSync(file, "utf8")).toBe(
      `${process.pid} ${startTimeOf(process.pid)}`,
    );
  });

  it("is taken over from a killed run whose pid a new process got", () => {
    writeFileSync(file, `${parentPid} Thu Jan  1 00:00:00 2026`);

    expect(lockHolder(file)).toBeUndefined();
    acquireLock(file);
    expect(readFileSync(file, "utf8").split(" ")[0]).toBe(String(process.pid));
  });

  it("counts a file with only a live pid, as older code writes it", () => {
    writeFileSync(file, String(parentPid));

    expect(lockHolder(file)).toBe(parentPid);
  });

  it("is released only by the process that holds it", () => {
    acquireLock(file);
    releaseLock(file);
    expect(existsSync(file)).toBe(false);
  });
});

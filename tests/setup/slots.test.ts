import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { describe, expect, it } from "vitest";
import { acquireSlot, ownsSlot } from "./slots";

const newDir = () => mkdtempSync(path.join(tmpdir(), "slots-test-"));

describe("acquireSlot", () => {
  it("makes a 4th sandbox wait until one of 3 holders releases its slot", async () => {
    const dir = newDir();
    const releases = await Promise.all(
      [0, 1, 2].map(() => acquireSlot({ dir, pollMs: 5 })),
    );

    let waited = false;
    let fourth: (() => void) | undefined;
    const pending = acquireSlot({
      dir,
      pid: process.ppid,
      pollMs: 5,
      onWait: () => {
        waited = true;
      },
    }).then((release) => {
      fourth = release;
    });

    await delay(50);
    expect(waited).toBe(true);
    expect(fourth).toBeUndefined();

    releases[1]();
    await pending;
    expect(fourth).toBeDefined();
    expect(readFileSync(path.join(dir, "1"), "utf8")).toBe(
      String(process.ppid),
    );
    expect(ownsSlot(process.ppid, { dir })).toBe(true);
  });

  it("takes a slot whose file holds no pid", async () => {
    const dir = newDir();
    for (const index of [0, 1, 2]) {
      writeFileSync(path.join(dir, String(index)), "");
    }

    await acquireSlot({ dir, pollMs: 5 });

    expect(readFileSync(path.join(dir, "0"), "utf8")).toBe(String(process.pid));
  });

  it("takes a slot whose owner process is dead", async () => {
    const dir = newDir();
    const deadPid = spawnSync("true").pid;
    for (const index of [0, 1, 2]) {
      writeFileSync(path.join(dir, String(index)), String(deadPid));
    }

    const release = await acquireSlot({ dir, pollMs: 5 });

    expect(readFileSync(path.join(dir, "0"), "utf8")).toBe(String(process.pid));
    release();
    expect(ownsSlot(process.pid, { dir })).toBe(false);
  });
});

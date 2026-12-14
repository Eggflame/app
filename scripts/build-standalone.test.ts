import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

let root: string;
let bin: string;
let calls: string;

const stub = (name: string, body: string) => {
  const path = join(bin, name);
  writeFileSync(
    path,
    `#!/usr/bin/env bash\necho "${name} $*" >> "$CALLS"\n${body}\n`,
  );
  chmodSync(path, 0o755);
};

const build = (machine: string, glibc: boolean) => {
  const { NEXT_PUBLIC_APP_URL: _, ...env } = process.env;
  return spawnSync("bash", [join(root, "scripts", "build-standalone.sh")], {
    encoding: "utf8",
    env: {
      ...env,
      CALLS: calls,
      FAKE_MACHINE: machine,
      FAKE_GLIBC: glibc ? "yes" : "",
      PATH: `${bin}:${process.env.PATH}`,
    },
  });
};

const pnpmCalls = () =>
  existsSync(calls)
    ? readFileSync(calls, "utf8")
        .split("\n")
        .filter((line) => line.startsWith("pnpm "))
    : [];

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "build-standalone-"));
  bin = join(root, "bin");
  calls = join(root, "calls.log");
  mkdirSync(join(root, "scripts"));
  mkdirSync(bin);
  copyFileSync(
    join(import.meta.dirname, "build-standalone.sh"),
    join(root, "scripts", "build-standalone.sh"),
  );
  stub("uname", `[[ "$*" == "-sm" ]] && echo "$FAKE_MACHINE"`);
  stub("getconf", `[[ -n $FAKE_GLIBC ]] && echo "glibc 2.41"`);
  stub("pnpm", "exit 0");
});

beforeEach(() => {
  rmSync(calls, { force: true });
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("build-standalone.sh", () => {
  it.each([
    ["a Mac", "Darwin arm64", true],
    ["Linux on Arm", "Linux aarch64", true],
    ["Linux x86_64 without glibc", "Linux x86_64", false],
  ])(
    "refuses to build on %s, before it installs anything",
    (_, machine, glibc) => {
      const result = build(machine, glibc);

      expect(result.status).toBe(1);
      expect(result.stdout).toContain("Build on Linux x86_64 with glibc");
      expect(pnpmCalls()).toEqual([]);
    },
  );

  it("builds on Linux x86_64 with glibc", () => {
    const result = build("Linux x86_64", true);

    expect(result.status).toBe(0);
    expect(pnpmCalls()).toEqual([
      "pnpm install --frozen-lockfile",
      "pnpm db:generate",
      "pnpm build",
    ]);
  });
});

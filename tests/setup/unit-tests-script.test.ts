import { spawnSync } from "node:child_process";
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SCRIPT = path.resolve(import.meta.dirname, "../../scripts/unit-tests.sh");

const run = (gitDiffExit: number, changedPaths: string) => {
  const root = mkdtempSync(path.join(tmpdir(), "unit-tests-"));
  const bin = path.join(root, "bin");
  mkdirSync(bin);
  mkdirSync(path.join(root, "scripts"));
  mkdirSync(path.join(root, ".github/scripts"), { recursive: true });
  copyFileSync(SCRIPT, path.join(root, "scripts/unit-tests.sh"));
  const tool = (file: string, body: string) => {
    writeFileSync(file, `#!/usr/bin/env bash\n${body}\n`);
    chmodSync(file, 0o755);
  };
  tool(
    path.join(bin, "git"),
    `case $1 in merge-base) echo abc;; diff) exit ${gitDiffExit};; *) ;; esac`,
  );
  tool(path.join(bin, "vitest"), `echo "vitest $*"`);
  tool(path.join(root, ".github/scripts/changed-paths.sh"), changedPaths);
  return spawnSync("bash", [path.join(root, "scripts/unit-tests.sh")], {
    encoding: "utf8",
    env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
  });
};

describe("scripts/unit-tests.sh", () => {
  it("stops when git diff fails, rather than run the app tests alone", () => {
    const result = run(1, "echo tooling=false");
    expect(result.status).not.toBe(0);
    expect(result.stdout).not.toContain("vitest");
  });

  it("runs only the app project when no tooling file changed", () => {
    const result = run(0, "echo tooling=false");
    expect(result.status).toBe(0);
    expect(result.stdout).toBe("vitest run --project app\n");
  });

  it("runs both projects when a tooling file changed", () => {
    const result = run(0, "echo tooling=true");
    expect(result.stdout).toBe("vitest run --project app --project tooling\n");
  });
});

import { spawnSync } from "node:child_process";
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const checkResponse = join(import.meta.dirname, "check-response.sh");
const printRollback = join(
  import.meta.dirname,
  "..",
  ".github",
  "scripts",
  "print-rollback.sh",
);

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

const run = (script: string, args: string[], answer = "") =>
  spawnSync("bash", [script, ...args], {
    encoding: "utf8",
    env: {
      ...process.env,
      ANSWER: answer,
      CALLS: calls,
      GITHUB_STEP_SUMMARY: "",
      PATH: `${bin}:${process.env.PATH}`,
    },
  });

const recorded = () => readFileSync(calls, "utf8").trim().split("\n");

beforeAll(() => {
  bin = mkdtempSync(join(tmpdir(), "smoke-bin-"));
  calls = join(bin, "calls.log");
  stub("curl", 'printf "%b" "$ANSWER"');
  stub("sleep", "");
  stub("gcloud", "");
});

beforeEach(() => writeFileSync(calls, ""));

afterAll(() => rmSync(bin, { recursive: true, force: true }));

describe("check-response.sh", () => {
  const url = "https://example.test/missing";

  it("passes on the expected status and body with one plain GET", () => {
    const result = run(
      checkResponse,
      [url, "404", "Not found"],
      "Not found\\n404",
    );
    expect(result.status).toBe(0);
    expect(recorded()).toEqual([
      `curl -s --max-time 10 -w \\n%{http_code} ${url}`,
    ]);
  });

  it.each([
    ["another status with the expected body", "Not found\\n503"],
    ["another body", "<h1>404</h1>\\n404"],
    ["no answer", "\\n000"],
  ])("fails on %s after it retries", (_, answer) => {
    const result = run(checkResponse, [url, "404", "Not found"], answer);
    expect(result.status).toBe(1);
    expect(result.stdout).toContain(`::error::${url} answered HTTP`);
    expect(recorded().filter((call) => call.startsWith("curl"))).toHaveLength(
      12,
    );
  });
});

describe("print-rollback.sh", () => {
  it("prints the rollback to the previous revision and runs nothing", () => {
    const result = run(printRollback, ["redirect", "redirect-00001-abc"]);
    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      "gcloud run services update-traffic redirect --to-revisions redirect-00001-abc=100 --project eggflame --region europe-west1",
    );
    expect(recorded()).toEqual([""]);
  });

  it("says how to find the revision when the deploy recorded none", () => {
    const result = run(printRollback, ["production", ""]);
    expect(result.stdout).toContain(
      "gcloud run revisions list --service production",
    );
    expect(result.stdout).toContain("--to-revisions <previous revision>=100");
  });
});

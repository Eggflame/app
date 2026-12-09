import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import {
  parseArgs,
  playwrightFailures,
  runIdOf,
  SUITES,
  verdict,
  vitestFailures,
} from "./agent-checks-report";

const MAX_JOBS_PER_RUN = 2;

type Job = { if?: string; strategy?: { matrix?: Record<string, unknown[]> } };
const workflow = parse(
  readFileSync(
    join(import.meta.dirname, "..", ".github/workflows/agent-checks.yaml"),
    "utf8",
  ),
) as {
  on: Record<string, { inputs: { suite: { options: string[] } } }>;
  jobs: Record<string, Job>;
};

const width = (job: Job) =>
  Object.values(job.strategy?.matrix ?? {}).reduce(
    (product, values) => product * values.length,
    1,
  );

describe("agent-checks.yaml", () => {
  it("runs only when an agent starts it", () => {
    expect(Object.keys(workflow.on)).toEqual(["workflow_dispatch"]);
  });

  it("offers the suites the command knows", () => {
    expect(workflow.on.workflow_dispatch.inputs.suite.options).toEqual([
      ...SUITES,
    ]);
  });

  it.each([...SUITES])(
    `uses at most ${MAX_JOBS_PER_RUN} jobs for %s, so agent runs leave room for the merge queue`,
    (suite) => {
      const jobs = Object.values(workflow.jobs).filter(
        (job) => job.if === `inputs.suite == '${suite}'`,
      );
      expect(jobs.length).toBeGreaterThan(0);
      expect(
        jobs.reduce((sum, job) => sum + width(job), 0),
      ).toBeLessThanOrEqual(MAX_JOBS_PER_RUN);
    },
  );

  it("starts every job for exactly one suite", () => {
    for (const job of Object.values(workflow.jobs)) {
      expect(job.if).toMatch(/^inputs\.suite == '[a-z0-9]+'$/);
    }
  });
});

describe("parseArgs", () => {
  const exists = (path: string) =>
    ["tests/e2e/auth.spec.ts", "tests/integration/invoices"].includes(path);

  it("takes spec files for e2e", () => {
    expect(parseArgs(["e2e", "tests/e2e/auth.spec.ts"], exists)).toEqual({
      suite: "e2e",
      persona: "admin",
      targets: ["tests/e2e/auth.spec.ts"],
    });
  });

  it("refuses a spec that does not exist, so a typo cannot pass green", () => {
    expect(parseArgs(["e2e", "tests/e2e/auht.spec.ts"], exists)).toEqual({
      error: expect.stringContaining("tests/e2e/auht.spec.ts"),
    });
  });

  it("takes integration paths and refuses others", () => {
    expect(
      parseArgs(["integration", "tests/integration/invoices"], exists),
    ).toMatchObject({ targets: ["tests/integration/invoices"] });
    expect(parseArgs(["integration", "src/lib"], exists)).toHaveProperty(
      "error",
    );
  });

  it("needs routes and a known persona for shots", () => {
    expect(parseArgs(["shots"], exists)).toHaveProperty("error");
    expect(parseArgs(["shots", "admin"], exists)).toHaveProperty("error");
    expect(
      parseArgs(["shots", "--persona", "nobody", "/brand"], exists),
    ).toHaveProperty("error");
    expect(
      parseArgs(["shots", "--persona", "brand", "/brand"], exists),
    ).toEqual({ suite: "shots", persona: "brand", targets: ["/brand"] });
  });

  it("refuses an unknown suite", () => {
    expect(parseArgs(["unit"], exists)).toHaveProperty("error");
  });
});

describe("runIdOf", () => {
  it("reads the run id from the URL gh prints", () => {
    expect(runIdOf("https://github.com/o/r/actions/runs/48303714292\n")).toBe(
      "48303714292",
    );
    expect(runIdOf("")).toBeUndefined();
  });
});

describe("vitestFailures", () => {
  it("names each failed test and a file that failed to load", () => {
    const result = vitestFailures(
      {
        numTotalTests: 3,
        testResults: [
          {
            name: "/ci/tests/integration/a.test.ts",
            status: "failed",
            assertionResults: [
              { fullName: "a works", status: "passed", failureMessages: [] },
              {
                fullName: "a pays once",
                status: "failed",
                failureMessages: [
                  "\u001b[31mAssertionError: 2 !== 1\u001b[39m",
                ],
              },
            ],
          },
          {
            name: "/ci/tests/integration/b.test.ts",
            status: "failed",
            message: "Cannot find module",
            assertionResults: [],
          },
        ],
      },
      "/ci",
    );
    expect(result.total).toBe(3);
    expect(result.failures).toEqual([
      {
        test: "tests/integration/a.test.ts › a pays once",
        message: "AssertionError: 2 !== 1",
        files: [],
      },
      {
        test: "tests/integration/b.test.ts",
        message: "Cannot find module",
        files: [],
      },
    ]);
  });
});

describe("playwrightFailures", () => {
  it("names failed and flaky tests with their trace", () => {
    const result = playwrightFailures({
      suites: [
        {
          title: "tests/e2e/auth.spec.ts",
          specs: [
            {
              title: "signs in",
              tests: [
                { projectName: "browser", status: "expected", results: [] },
              ],
            },
          ],
          suites: [
            {
              title: "sign out",
              specs: [
                {
                  title: "clears the session",
                  tests: [
                    {
                      projectName: "browser",
                      status: "unexpected",
                      results: [
                        {
                          status: "failed",
                          error: { message: "expected 1\nreceived 2" },
                          attachments: [
                            { name: "trace", path: "/r/trace.zip" },
                            { name: "stdout" },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    });
    expect(result.total).toBe(2);
    expect(result.failures).toEqual([
      {
        test: "[browser] › tests/e2e/auth.spec.ts › sign out › clears the session",
        message: "expected 1\nreceived 2",
        files: ["/r/trace.zip"],
      },
    ]);
  });
});

describe("verdict", () => {
  it("passes only a successful run that ran tests", () => {
    expect(verdict({ suite: "e2e", conclusion: "success", total: 3 })).toEqual({
      ok: true,
    });
    expect(
      verdict({ suite: "shots", conclusion: "success", total: undefined }),
    ).toEqual({ ok: true });
  });

  it.each([
    ["a failed run", "integration", "failure", 10],
    ["a cancelled run", "e2e", "cancelled", undefined],
    ["a run with no report", "e2e", "success", undefined],
    ["a run with no report", "integration", "success", undefined],
    ["a run that ran no test", "e2e", "success", 0],
    ["a failed screenshot run", "shots", "failure", undefined],
  ] as const)("fails %s (%s)", (_name, suite, conclusion, total) => {
    expect(verdict({ suite, conclusion, total })).toMatchObject({ ok: false });
  });
});

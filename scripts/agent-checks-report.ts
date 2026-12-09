import { existsSync } from "node:fs";
import { stripVTControlCharacters } from "node:util";

export const SUITES = ["integration", "e2e", "shots"] as const;
export type Suite = (typeof SUITES)[number];
export const PERSONAS = ["admin", "brand", "creator"] as const;

export interface Failure {
  test: string;
  message: string;
  files: string[];
}

export type Parsed =
  | {
      suite: Suite;
      persona: string;
      targets: string[];
      update: boolean;
      runs: string;
    }
  | { error: string };

const SPEC = /^tests\/(e2e|api)\/.+\.spec\.ts$/;
const INTEGRATION = /^tests\/integration\//;

export const parseArgs = (
  args: string[],
  exists: (path: string) => boolean = existsSync,
): Parsed => {
  const [suite, ...rest] = args;
  if (!SUITES.includes(suite as Suite)) {
    return {
      error: `Name a suite: ${SUITES.join(", ")}. Got "${suite ?? ""}".`,
    };
  }
  let persona = "admin";
  let update = false;
  let runs = "";
  let runsGiven = false;
  const targets: string[] = [];
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--persona") {
      persona = rest[++i] ?? "";
      continue;
    }
    if (rest[i] === "-u" || rest[i] === "--update") {
      update = true;
      continue;
    }
    if (rest[i] === "--runs") {
      runsGiven = true;
      runs = rest[++i] ?? "";
      continue;
    }
    targets.push(rest[i]);
  }
  if ((update || runsGiven) && suite !== "integration") {
    return { error: "-u and --runs work only for the integration suite." };
  }
  if (runsGiven && !/^[1-9]\d{0,4}$/.test(runs)) {
    return { error: "--runs takes a whole number from 1 to 99999." };
  }
  if (!PERSONAS.includes(persona as (typeof PERSONAS)[number])) {
    return { error: `--persona must be one of ${PERSONAS.join(", ")}.` };
  }
  if (suite === "shots") {
    if (targets.length === 0) {
      return { error: "Name the routes to screenshot, for example /admin." };
    }
    const bad = targets.filter((route) => !route.startsWith("/"));
    if (bad.length) return { error: `Routes start with /: ${bad.join(" ")}` };
  }
  if (suite === "e2e") {
    const bad = targets.filter((spec) => !SPEC.test(spec) || !exists(spec));
    if (bad.length) {
      return {
        error: `Not a spec file in tests/e2e or tests/api: ${bad.join(" ")}`,
      };
    }
  }
  if (suite === "integration") {
    const bad = targets.filter(
      (file) => !INTEGRATION.test(file) || !exists(file),
    );
    if (bad.length) {
      return {
        error: `Not a path in tests/integration: ${bad.join(" ")}`,
      };
    }
  }
  return { suite: suite as Suite, persona, targets, update, runs };
};

export const runIdOf = (output: string) =>
  /\/actions\/runs\/(\d+)/.exec(output)?.[1];

const firstLines = (text: string, count = 6) =>
  stripVTControlCharacters(text)
    .split("\n")
    .filter((line) => line.trim())
    .slice(0, count)
    .join("\n");

interface VitestReport {
  numTotalTests: number;
  testResults: {
    name: string;
    message?: string;
    status: string;
    assertionResults: {
      fullName: string;
      status: string;
      failureMessages: string[];
    }[];
  }[];
}

export const vitestFailures = (report: VitestReport, root: string) => {
  const failures: Failure[] = [];
  for (const file of report.testResults) {
    const name = file.name.startsWith(`${root}/`)
      ? file.name.slice(root.length + 1)
      : file.name;
    const failed = file.assertionResults.filter(
      (test) => test.status === "failed",
    );
    for (const test of failed) {
      failures.push({
        test: `${name} › ${test.fullName}`,
        message: firstLines(test.failureMessages.join("\n")),
        files: [],
      });
    }
    if (file.status === "failed" && failed.length === 0) {
      failures.push({
        test: name,
        message: firstLines(file.message ?? "The file failed to run."),
        files: [],
      });
    }
  }
  return { total: report.numTotalTests, failures };
};

interface PlaywrightSuite {
  title: string;
  file?: string;
  suites?: PlaywrightSuite[];
  specs?: {
    title: string;
    tests: {
      projectName: string;
      status: string;
      results: {
        status: string;
        error?: { message?: string };
        errors?: { message?: string }[];
        attachments?: { name: string; path?: string }[];
      }[];
    }[];
  }[];
}

export interface PlaywrightReport {
  suites: PlaywrightSuite[];
  errors?: { message?: string }[];
}

export const playwrightFailures = (report: PlaywrightReport) => {
  const failures: Failure[] = [];
  let total = 0;
  const walk = (suite: PlaywrightSuite, titles: string[]) => {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        total += 1;
        if (test.status !== "unexpected" && test.status !== "flaky") continue;
        const failed =
          test.results.find(
            (result) => result.error || result.errors?.length,
          ) ?? test.results.at(-1);
        const message =
          failed?.error?.message ??
          failed?.errors?.map((error) => error.message).join("\n") ??
          "";
        failures.push({
          test: [`[${test.projectName}]`, ...titles, spec.title].join(" › "),
          message: `${test.status === "flaky" ? "(flaky: passed on retry) " : ""}${firstLines(message)}`,
          files: test.results
            .flatMap((result) => result.attachments ?? [])
            .map((attachment) => attachment.path)
            .filter((path): path is string => Boolean(path)),
        });
      }
    }
    for (const child of suite.suites ?? []) {
      walk(child, [...titles, child.title]);
    }
  };
  for (const file of report.suites) walk(file, [file.title]);
  for (const error of report.errors ?? []) {
    failures.push({
      test: "(outside a test)",
      message: firstLines(error.message ?? ""),
      files: [],
    });
  }
  return { total, failures };
};

export const formatFailures = (failures: Failure[]) =>
  failures
    .map(({ test, message, files }) =>
      [
        `✘ ${test}`,
        ...message.split("\n").map((line) => `    ${line}`),
        ...files.map((file) => `    ${file}`),
      ].join("\n"),
    )
    .join("\n\n");

export const verdict = ({
  suite,
  conclusion,
  total,
}: {
  suite: Suite;
  conclusion: string;
  total: number | undefined;
}): { ok: true } | { ok: false; reason: string } => {
  if (conclusion === "cancelled") {
    return {
      ok: false,
      reason:
        "The run was cancelled. A newer run of this suite on this branch replaces an older one.",
    };
  }
  if (conclusion !== "success") {
    return { ok: false, reason: `The run ended with ${conclusion}.` };
  }
  if (suite === "shots") return { ok: true };
  if (total === undefined) {
    return { ok: false, reason: "The run left no test report." };
  }
  if (total === 0) {
    return { ok: false, reason: "No test ran. Check the targets." };
  }
  return { ok: true };
};

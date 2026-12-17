import { readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import config from "../../vitest.config";

const ROOT = path.resolve(import.meta.dirname, "../..");

type Project = {
  test: { name: string; include: string[]; exclude?: string[] };
};
const projects = ((config.test?.projects ?? []) as unknown as Project[]).map(
  (project) => project.test,
);

const owners = (file: string) =>
  projects
    .filter(
      ({ include, exclude = [] }) =>
        include.some((glob) => path.matchesGlob(file, glob)) &&
        !exclude.some((glob) => path.matchesGlob(file, glob)),
    )
    .map(({ name }) => name);

const rootTests = readdirSync(path.join(ROOT, "src"))
  .filter((name) => /\.(test|spec)\.tsx?$/.test(name))
  .map((name) => `src/${name}`);

describe("Vitest projects", () => {
  it("finds the test files at the src root", () => {
    expect(rootTests.length).toBeGreaterThan(0);
  });

  it.each(rootTests)("runs %s in exactly one project", (file) => {
    expect(
      owners(file).length,
      `${file} must run in one Vitest project. Name it in TOOLING_TESTS_AT_SRC_ROOT in vitest.config.ts if it tests CI, deploy or test tooling. Otherwise it runs in app.`,
    ).toBe(1);
  });

  it("runs a new test at the src root in app, which every change runs", () => {
    expect(owners("src/new-thing.test.ts")).toEqual(["app"]);
  });

  it("runs the scan of every tracked file for unpinned CLIs in app", () => {
    expect(owners("src/test/release-age.test.ts")).toEqual(["app"]);
  });

  it("names only tooling tests that exist", () => {
    expect(
      projects
        .flatMap(({ include }) => include)
        .filter((glob) => /^src\/[^/*{]+$/.test(glob))
        .filter((file) => !rootTests.includes(file)),
      "Remove the file from TOOLING_TESTS_AT_SRC_ROOT in vitest.config.ts.",
    ).toEqual([]);
  });
});

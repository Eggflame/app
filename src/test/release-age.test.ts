import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "../..");
const read = (file: string) => readFileSync(path.join(ROOT, file), "utf8");

const FETCHES_PACKAGE =
  /\b(?:npx|pnpx|bunx|pnpm dlx|yarn dlx|(?:npm (?:i|install)|pnpm add) (?:-g|--global))(?:\s+-[-\w]+)*\s+((?:\$\{\{[^}]*\}\}|[^\s$`'"])+)/g;
const EXACT_SPEC = /^(?:@[\w.-]+\/)?[\w.-]+@(?:\d+\.\d+\.\d+|\$\{\{[^}]+\}\})$/;
const SELF_TESTED = ["src/test/release-age.test.ts", "src/versions.test.ts"];

const unpinnedFetches = (source: string) =>
  [...source.matchAll(FETCHES_PACKAGE)]
    .map((match) => match[1])
    .filter((spec) => !EXACT_SPEC.test(spec));

const trackedFiles = () =>
  execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard"],
    {
      cwd: ROOT,
      encoding: "utf8",
    },
  )
    .split("\n")
    .filter(
      (file) =>
        file && !SELF_TESTED.includes(file) && !file.endsWith("pnpm-lock.yaml"),
    );

describe("release-age rule", () => {
  it("finds a package fetched without an exact version", () => {
    expect(
      unpinnedFetches(
        "pnpm dlx a@latest x\nnpx -y b@12 y\nnpx c\npnpm add -g f@next\n`npx g@1.2.3`\nnpm install -g d@1.2.3\nnpx --yes e@$" +
          "{{ steps.v.outputs.version }}",
      ),
    ).toEqual(["a@latest", "b@12", "c", "f@next"]);
  });

  it("fetches every CLI at an exact version", () => {
    const unpinned = trackedFiles().flatMap((file) => {
      let source: string;
      try {
        source = read(file);
      } catch {
        return [];
      }
      return unpinnedFetches(source).map((spec) => `${file}: ${spec}`);
    });

    expect(
      unpinned,
      "npx, pnpm dlx and npm install -g skip the lockfile, so a tag or range installs a release younger than minimumReleaseAge. Name an exact version, at least 7 days old.",
    ).toEqual([]);
  });
});

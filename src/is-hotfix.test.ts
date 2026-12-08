import { execFileSync } from "node:child_process";
import path from "node:path";
import { expect, it } from "vitest";

const SCRIPT = path.resolve(
  import.meta.dirname,
  "../.github/scripts/is-hotfix.sh",
);
const REPO = "Eggflame/app";

const isHotfix = (headRef: string, headRepo = REPO, baseRef = "main") =>
  execFileSync("bash", [SCRIPT, headRef, headRepo, baseRef], {
    env: { ...process.env, GITHUB_REPOSITORY: REPO },
    encoding: "utf8",
  }).trim();

it("takes a hotfix/ branch of this repository into main", () => {
  expect(isHotfix("hotfix/login-loop")).toBe("hotfix=true");
});

it("gives every other branch the full suite", () => {
  expect(isHotfix("feat/hotfix-banner")).toBe("hotfix=false");
  expect(isHotfix("hotfix")).toBe("hotfix=false");
  expect(isHotfix("Hotfix/login-loop")).toBe("hotfix=false");
  expect(isHotfix("")).toBe("hotfix=false");
});

it("never takes a hotfix/ branch from a fork", () => {
  expect(isHotfix("hotfix/login-loop", "fork/app")).toBe("hotfix=false");
});

it("never takes a hotfix/ branch into another base", () => {
  expect(isHotfix("hotfix/login-loop", REPO, "release")).toBe("hotfix=false");
});

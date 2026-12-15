import { appendFileSync } from "node:fs";
import { pickBase, touchesMoney } from "./release";
import { git, listReleases, productionRuns } from "./release-gate";

const main = () => {
  const sha = process.argv[2];
  const tag = process.env.GITHUB_REF_NAME;
  if (!sha || !tag) throw new Error("Usage: GITHUB_REF_NAME=<tag> <sha>");
  const releases = listReleases().filter((release) => release.tagName !== tag);
  const baseTag = pickBase(releases, productionRuns);
  const base = git("rev-parse", `${baseTag}^{commit}`);
  const files = git("diff", "--name-only", base, sha)
    .split("\n")
    .filter(Boolean);
  const money = touchesMoney(files);
  appendFileSync(process.env.GITHUB_OUTPUT ?? "/dev/null", `money=${money}\n`);
  const line = money
    ? `Money code: changed since ${baseTag}. Approval needed.`
    : `Money code: unchanged since ${baseTag}.`;
  console.log(line);
  appendFileSync(process.env.GITHUB_STEP_SUMMARY ?? "/dev/null", `${line}\n`);
};

try {
  main();
} catch (error) {
  console.error(`::error::${(error as Error).message}`);
  process.exitCode = 1;
}

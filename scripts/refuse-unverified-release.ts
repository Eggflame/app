import { pickBase } from "./release";
import {
  devserverPushRuns,
  git,
  isOnMain,
  listReleases,
  productionRuns,
  refuseUnverifiedSince,
} from "./release-gate";

const main = () => {
  const sha = process.argv[2];
  const tag = process.env.GITHUB_REF_NAME;
  if (!sha || !tag) throw new Error("Usage: GITHUB_REF_NAME=<tag> <sha>");
  git("fetch", "--quiet", "origin", "main");
  if (!isOnMain(sha)) {
    console.log(
      `${sha} is not on main: a hotfix release. The devserver runs of main do not apply.`,
    );
    return;
  }
  const releases = listReleases().filter((release) => release.tagName !== tag);
  const base = git(
    "rev-parse",
    `${pickBase(releases, productionRuns)}^{commit}`,
  );
  const since = git("log", "--format=%H", `${base}..${sha}`)
    .split("\n")
    .filter(Boolean);
  const commits = since.length > 0 ? since : [sha];
  refuseUnverifiedSince(commits, base, devserverPushRuns(commits));
  console.log(
    `${sha} changed nothing the deploy uses, or passed the full e2e suite after a deploy.`,
  );
};

try {
  main();
} catch (error) {
  console.error(`::error::${(error as Error).message}`);
  process.exitCode = 1;
}

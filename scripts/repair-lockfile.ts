import { spawnSync } from "node:child_process";
import path from "node:path";

const PACKAGES = [".", "services/redirect"];

export type Run = (
  dir: string,
  args: string[],
) => { status: number | null; output: string };

const LOCKFILE_ONLY = ["install", "--lockfile-only", "--ignore-scripts"];

export function youngPackages(output: string): string[] {
  const names = [...output.matchAll(/^\s*(\S+)@[^@\s]+ was published at /gm)]
    .map((match) => match[1])
    .filter((name): name is string => name !== undefined);
  return [...new Set(names)].sort();
}

export function repair(run: Run, dir: string): string[] {
  const first = run(dir, LOCKFILE_ONLY);
  if (first.status === 0) return [];
  const young = youngPackages(first.output);
  if (young.length === 0) {
    throw new Error(
      `\`pnpm install --lockfile-only\` failed in ${dir} for a reason other than minimumReleaseAge. Fix it in the PR.\n${first.output}`,
    );
  }
  run(dir, ["update", ...young, "--lockfile-only", "--ignore-scripts"]);
  const second = run(dir, LOCKFILE_ONLY);
  if (second.status !== 0) {
    throw new Error(
      `No version of ${young.join(", ")} in ${dir} is both older than minimumReleaseAge and inside the range in package.json. Wait until the version Dependabot chose is old enough, then comment \`@dependabot recreate\` on the PR.\n${second.output}`,
    );
  }
  return young;
}

const run: Run = (dir, args) => {
  const result = spawnSync("pnpm", args, {
    cwd: dir,
    encoding: "utf8",
    input: "",
    maxBuffer: 64 * 1024 * 1024,
  });
  return { status: result.status, output: result.stdout + result.stderr };
};

function main() {
  for (const dir of PACKAGES) {
    const young = repair(run, dir);
    if (young.length) {
      console.log(`${dir}: re-resolved ${young.join(", ")}`);
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  main();
}

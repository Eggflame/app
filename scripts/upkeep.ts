import { execFileSync, spawnSync } from "node:child_process";
import path from "node:path";

export const TITLE = "Weekly upkeep";
// Prisma 7 has no MongoDB support; we wait for Prisma 8 GA (see docs/decisions.md).
const HELD_MAJORS = ["prisma", "@prisma/*"];
const PACKAGES = [".", "services/redirect"];
const BOT = "github-actions[bot]";

type Outdated = Record<
  string,
  { current?: string; wanted: string; latest: string; isDeprecated: boolean }
>;
type Audit = {
  advisories: Record<
    string,
    {
      module_name: string;
      severity: string;
      title: string;
      patched_versions: string;
      url: string;
      findings: { paths: string[] }[];
    }
  >;
};
type PullRequest = { title: string; url: string };

export type Findings = {
  packages: { dir: string; outdated: Outdated; audit: Audit }[];
  alerts: unknown[];
  pullRequests: PullRequest[];
};

const SEVERITIES = ["critical", "high", "moderate", "medium", "low", "info"];

const plain = (text: string) => `\`${text.replace(/[`\r\n]+/g, " ").trim()}\``;

const held = (name: string) =>
  HELD_MAJORS.some((pattern) =>
    pattern.endsWith("*")
      ? name.startsWith(pattern.slice(0, -1))
      : name === pattern,
  );

const majorOf = (version: string) => Number(version.split(".")[0]);

const majors = ({ dir, outdated }: Findings["packages"][number]) =>
  Object.entries(outdated)
    .map(([name, entry]) => ({
      name,
      from: entry.current ?? entry.wanted,
      to: entry.latest,
    }))
    .filter(
      ({ name, from, to }) =>
        !to.includes("-") && majorOf(to) > majorOf(from) && !held(name),
    )
    .map(
      ({ name, from, to }) => `- ${plain(name)} ${from} → ${to} in \`${dir}\``,
    );

const deprecated = ({ dir, outdated }: Findings["packages"][number]) =>
  Object.entries(outdated)
    .filter(([, entry]) => entry.isDeprecated)
    .map(([name]) => `- ${plain(name)} in \`${dir}\``);

const bySeverity = <T>(items: T[], severity: (item: T) => string) =>
  items.toSorted(
    (a, b) => SEVERITIES.indexOf(severity(a)) - SEVERITIES.indexOf(severity(b)),
  );

const advisories = ({ dir, audit }: Findings["packages"][number]) =>
  bySeverity(Object.values(audit.advisories), (a) => a.severity).map(
    (a) =>
      `- ${a.severity}: ${plain(a.module_name)} in \`${dir}\`, fixed in ${plain(a.patched_versions)}. ${plain(a.title)} ${a.url}`,
  );

export function heldAdvisories({ dir, audit }: Findings["packages"][number]) {
  return Object.values(audit.advisories)
    .filter((a) =>
      a.findings.some((finding) =>
        finding.paths.some((p) => p.split(">").some(held)),
      ),
    )
    .map(
      (a) =>
        `${a.severity}: ${a.module_name} in ${dir}, fixed in ${a.patched_versions}. ${a.title} ${a.url}`,
    );
}

const section = (heading: string, todo: string, lines: string[]) =>
  lines.length ? [`## ${heading}`, "", todo, "", ...lines, ""] : [];

export function report({ packages, alerts, pullRequests }: Findings): {
  clean: boolean;
  body: string;
} {
  const sections = [
    ...section(
      "Known vulnerabilities (`pnpm audit --prod`)",
      "Fix each one, or file an issue that says why not.",
      packages.flatMap(advisories),
    ),
    ...section(
      "Open Dependabot alerts",
      "Fix each one, or file an issue that says why not. This repository is public, so the details stay on the Security tab.",
      alerts.length
        ? [`- ${alerts.length} open, under Security → Dependabot`]
        : [],
    ),
    ...section(
      "New major versions",
      "Each one gets its own issue.",
      packages.flatMap(majors),
    ),
    ...section(
      "Deprecated packages",
      "Replace each one, or file an issue that says why not.",
      packages.flatMap(deprecated),
    ),
    ...section(
      "Open Dependabot PRs",
      "Find out why each one is red or waiting.",
      pullRequests.map((pr) => `- ${plain(pr.title)} ${pr.url}`),
    ),
  ];
  const clean = sections.length === 0;
  return {
    clean,
    body: [
      "The `upkeep.yaml` workflow rewrites this text every week, so write notes as comments.",
      `Dependabot opens no major updates, so this issue lists them. Majors of ${HELD_MAJORS.map(plain).join(" and ")} are held back.`,
      "",
      ...(clean ? ["Nothing to do."] : sections),
    ].join("\n"),
  };
}

export function parseOutput<T>(
  command: string,
  {
    status,
    stdout,
    stderr,
  }: { status: number | null; stdout: string; stderr: string },
): T {
  if (status === 0 || status === 1) {
    try {
      const parsed = JSON.parse(stdout);
      if (!parsed.error) return parsed;
    } catch {}
  }
  throw new Error(
    `\`${command}\` failed (exit ${status}). Run it locally and fix the cause; this run changed nothing.\n${stderr}${stdout.slice(0, 2000)}`,
  );
}

type Gh = (args: string[]) => string;

export function publish(gh: Gh, { clean, body }: ReturnType<typeof report>) {
  const open: { number: number; title: string }[] = JSON.parse(
    gh([
      "api",
      "--paginate",
      "--slurp",
      `repos/{owner}/{repo}/issues?state=open&per_page=100&creator=${encodeURIComponent(BOT)}`,
    ]),
  ).flat();
  const existing = open.find((issue) => issue.title === TITLE);
  if (existing) {
    gh(["issue", "edit", String(existing.number), "--body", body]);
  } else if (!clean) {
    gh([
      "issue",
      "create",
      "--title",
      TITLE,
      "--label",
      "type: chore",
      "--label",
      "area: tooling",
      "--body",
      body,
    ]);
  }
}

const gh: Gh = (args) => execFileSync("gh", args, { encoding: "utf8" });

function pnpm<T>(dir: string, args: string[]): T {
  const result = spawnSync("pnpm", args, {
    cwd: dir,
    encoding: "utf8",
    input: "",
    maxBuffer: 64 * 1024 * 1024,
  });
  return parseOutput(`pnpm ${args.join(" ")}`, result);
}

export function auditHeld(audit: (dir: string) => Audit) {
  const found = PACKAGES.flatMap((dir) =>
    heldAdvisories({ dir, outdated: {}, audit: audit(dir) }),
  );
  if (found.length === 0) {
    return {
      exitCode: 0,
      message: `No advisory reaches ${HELD_MAJORS.join(" or ")}.`,
    };
  }
  return {
    exitCode: 1,
    message: [
      `These advisories reach a package whose major we hold back (${HELD_MAJORS.join(", ")}). Add a pnpm override in pnpm-workspace.yaml that moves the vulnerable package to its fixed version. When no fixed version fits, add the advisory's GHSA id to auditConfig.ignoreGhsas there and file an issue that says why.`,
      ...found.map((line) => `- ${line}`),
    ].join("\n"),
  };
}

function main() {
  const findings: Findings = {
    packages: PACKAGES.map((dir) => ({
      dir,
      outdated: pnpm(dir, ["outdated", "--format", "json"]),
      audit: pnpm(dir, ["audit", "--prod", "--json"]),
    })),
    alerts: JSON.parse(
      gh([
        "api",
        "--paginate",
        "--slurp",
        "repos/{owner}/{repo}/dependabot/alerts?state=open&per_page=100",
      ]),
    ).flat(),
    pullRequests: JSON.parse(
      gh(["pr", "list", "--author", "app/dependabot", "--json", "title,url"]),
    ),
  };
  const result = report(findings);
  console.log(result.body);
  if (!process.argv.includes("--dry-run")) publish(gh, result);
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  if (process.argv.includes("--audit-held")) {
    const { exitCode, message } = auditHeld((dir) =>
      pnpm(dir, ["audit", "--json"]),
    );
    (exitCode ? console.error : console.log)(message);
    process.exitCode = exitCode;
  } else main();
}

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { parse } from "yaml";
import {
  auditHeld,
  type Findings,
  heldAdvisories,
  parseOutput,
  publish,
  report,
  TITLE,
} from "./upkeep";

const outdated = JSON.stringify({
  "@playwright/test": {
    current: "1.65.1",
    latest: "1.65.2",
    wanted: "1.65.1",
    isDeprecated: false,
  },
  "@react-email/components": {
    current: "1.0.12",
    latest: "1.0.12",
    wanted: "1.0.12",
    isDeprecated: true,
  },
  "@prisma/client": {
    current: "6.19.3",
    latest: "7.10.1",
    wanted: "6.19.3",
    isDeprecated: false,
  },
  hono: {
    current: "4.13.23",
    latest: "5.0.0-rc.1",
    wanted: "4.13.23",
    isDeprecated: false,
  },
  zod: { wanted: "4.1.0", latest: "5.0.0", isDeprecated: false },
});

const audit = JSON.stringify({
  advisories: {
    "1251581": {
      module_name: "minimatch",
      severity: "low",
      title: "minimatch: cache poisoning by @someone",
      patched_versions: ">=11.0.10",
      url: "https://github.com/advisories/GHSA-3924-r96c-gp9w",
      findings: [{ paths: [".>shadcn>ts-morph>@ts-morph/common>minimatch"] }],
    },
    "1250823": {
      module_name: "cross-spawn",
      severity: "critical",
      title: "cross-spawn: Command injection on Windows",
      patched_versions: ">=7.1.0",
      url: "https://github.com/advisories/GHSA-ghv9-86vm-4v8m",
      findings: [{ paths: [".>shadcn>execa>cross-spawn"] }],
    },
  },
});

const findings: Findings = {
  packages: [
    {
      dir: ".",
      outdated: parseOutput("pnpm outdated", {
        status: 1,
        stdout: outdated,
        stderr: "",
      }),
      audit: parseOutput("pnpm audit", {
        status: 1,
        stdout: audit,
        stderr: "",
      }),
    },
  ],
  alerts: [
    {
      html_url: "https://github.com/o/r/security/dependabot/8",
      dependency: {
        package: { name: "js-yaml" },
        manifest_path: "pnpm-lock.yaml",
      },
      security_advisory: { severity: "high", summary: "js-yaml: slow merge" },
    },
  ],
  pullRequests: [{ title: "Bump zod", url: "https://github.com/o/r/pull/1" }],
};

const nothing: Findings = {
  packages: [{ dir: ".", outdated: {}, audit: { advisories: {} } }],
  alerts: [],
  pullRequests: [],
};

describe("upkeep report", () => {
  const { body, clean } = report(findings);

  it("lists stable new majors, and neither held nor prerelease ones", () => {
    expect(body).toContain("- `zod` 4.1.0 → 5.0.0 in `.`");
    expect(body).not.toContain("@prisma/client`");
    expect(body).not.toContain("hono");
    expect(body).not.toContain("@playwright/test");
  });

  it("lists advisories worst first, alerts, deprecations and open PRs", () => {
    expect(clean).toBe(false);
    expect(body.indexOf("cross-spawn")).toBeLessThan(body.indexOf("minimatch"));
    expect(body).toContain("- 1 open, under Security → Dependabot");
    expect(body).toContain("- `@react-email/components` in `.`");
    expect(body).toContain("- `Bump zod` https://github.com/o/r/pull/1");
  });

  it("copies no detail of a private alert into the public issue", () => {
    expect(body).not.toContain("js-yaml");
    expect(body).not.toContain("security/dependabot/8");
  });

  it("keeps outside text in code spans, so it notifies nobody", () => {
    expect(body).toContain("`minimatch: cache poisoning by @someone`");
  });

  it("says so when there is nothing to do", () => {
    expect(report(nothing)).toMatchObject({ clean: true });
    expect(report(nothing).body).toContain("Nothing to do.");
  });

  it("is the only place majors show up, because Dependabot opens none", () => {
    const config = parse(
      readFileSync(
        path.join(import.meta.dirname, "../.github/dependabot.yml"),
        "utf8",
      ),
    );
    const npm = config.updates.filter(
      (update: { "package-ecosystem": string }) =>
        update["package-ecosystem"] === "npm",
    );
    expect(npm.length).toBeGreaterThan(0);
    for (const update of npm) {
      expect(update.ignore).toEqual([
        {
          "dependency-name": "*",
          "update-types": ["version-update:semver-major"],
        },
      ]);
    }
  });
});

describe("command output", () => {
  it.each([
    { status: 2, stdout: "{}" },
    { status: 1, stdout: "ERR_PNPM_NO_LOCKFILE" },
    { status: 1, stdout: '{"error":{"code":"ERR_PNPM_AUDIT_BAD_RESPONSE"}}' },
  ])("fails instead of reporting a clean week for $stdout", (result) => {
    expect(() => parseOutput("pnpm audit", { ...result, stderr: "" })).toThrow(
      "this run changed nothing",
    );
  });
});

describe("upkeep issue", () => {
  const run = (open: { number: number; title: string }[], week: Findings) => {
    const gh = vi.fn((args: string[]) =>
      args[0] === "api" ? JSON.stringify([open]) : "",
    );
    publish(gh, report(week));
    return gh.mock.calls.slice(1).map(([args]) => args.slice(0, 3));
  };

  it("opens one issue", () => {
    expect(run([], findings)).toEqual([["issue", "create", "--title"]]);
  });

  it("opens the issue as a Task", () => {
    const gh = vi.fn((args: string[]) =>
      args[0] === "api" ? JSON.stringify([[]]) : "",
    );
    publish(gh, report(findings));
    expect(gh.mock.calls[1]?.[0].join(" ")).toContain("--type Task");
  });

  it("updates the open issue instead of opening another", () => {
    const open = [{ number: 7, title: TITLE }];
    expect(run(open, findings)).toEqual([["issue", "edit", "7"]]);
    expect(run(open, nothing)).toEqual([["issue", "edit", "7"]]);
  });

  it("opens nothing for a clean week", () => {
    expect(run([], nothing)).toEqual([]);
  });
});

describe("held audit", () => {
  const advisory = (module_name: string, paths: string[]) => ({
    module_name,
    severity: "high",
    title: `${module_name}: a flaw`,
    patched_versions: ">=9.9.9",
    url: "https://github.com/advisories/GHSA-0000-0000-0000",
    findings: [{ paths: [".>shadcn>execa"] }, { paths }],
  });
  const held = (advisories: Record<string, ReturnType<typeof advisory>>) =>
    heldAdvisories({ dir: ".", outdated: {}, audit: { advisories } });

  it("fails on an advisory whose path runs through a held package", () => {
    expect(
      held({
        "1": advisory("effect", [".>prisma>@prisma/config>effect"]),
        "2": advisory("prisma", [".>prisma"]),
      }),
    ).toEqual([
      "high: effect in ., fixed in >=9.9.9. effect: a flaw https://github.com/advisories/GHSA-0000-0000-0000",
      "high: prisma in ., fixed in >=9.9.9. prisma: a flaw https://github.com/advisories/GHSA-0000-0000-0000",
    ]);
  });

  it("leaves other advisories to the upkeep issue", () => {
    expect(
      held({ "1": advisory("cross-spawn", [".>shadcn>execa>cross-spawn"]) }),
    ).toEqual([]);
  });

  it("exits 1 on a held advisory and 0 without one", () => {
    const effect = advisory("effect", [".>prisma>@prisma/config>effect"]);
    const failed = auditHeld((dir) => ({
      advisories: Object.fromEntries(dir === "." ? [["1", effect]] : []),
    }));
    expect(failed.exitCode).toBe(1);
    expect(failed.message).toContain("- high: effect in .");
    expect(failed.message).toContain("ignoreGhsas");
    expect(auditHeld(() => ({ advisories: {} })).exitCode).toBe(0);
  });
});

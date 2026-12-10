import { execFileSync } from "node:child_process";
import path from "node:path";
import { expect, it } from "vitest";

const SCRIPT = path.resolve(
  import.meta.dirname,
  "../.github/scripts/changed-paths.sh",
);

const jobsFor = (...files: string[]) =>
  Object.fromEntries(
    execFileSync("bash", [SCRIPT], {
      input: files.join("\n"),
      encoding: "utf8",
    })
      .trim()
      .split("\n")
      .map((line) => {
        const [key, value] = line.split("=");
        return [key, value === "true"];
      }),
  );

const none = {
  workflows: false,
  app_checks: false,
  integration: false,
  app_image: false,
  app_deploy: false,
  redirect: false,
  cache: false,
  codeql: false,
};

const every = {
  workflows: true,
  app_checks: true,
  integration: true,
  app_image: true,
  app_deploy: true,
  redirect: true,
  cache: true,
  codeql: true,
};

it.each([
  ["docs only", ["docs/roadmap.md", "README.md"], none],
  ["projections definitions", [".github/projections/prisma-schema.json"], none],
  [
    "projections bookmarks are linted",
    [".projections-bookmarks.json"],
    { ...none, app_checks: true },
  ],
  [
    "dependabot config",
    [".github/dependabot.yml"],
    { ...none, workflows: true },
  ],
  ["zizmor config", [".github/zizmor.yml"], { ...none, workflows: true }],
  [
    "actionlint config",
    [".github/actionlint.yaml"],
    { ...none, workflows: true },
  ],
  [
    "scanner versions",
    [".github/scripts/install-tool.sh"],
    { ...none, workflows: true, codeql: true },
  ],
  [
    "app source",
    ["src/app/page.tsx"],
    {
      ...none,
      integration: true,
      codeql: true,
      app_checks: true,
      app_deploy: true,
      cache: true,
    },
  ],
  ["e2e specs", ["tests/e2e/login.spec.ts"], { ...none, app_checks: true }],
  [
    "integration tests",
    ["tests/integration/payouts/release.integration.test.ts"],
    { ...none, app_checks: true, integration: true },
  ],
  [
    "unit tests",
    ["src/lib/money.test.ts"],
    { ...none, integration: true, app_checks: true },
  ],
  [
    "shared mocks",
    ["src/lib/__mocks__/prisma.ts"],
    {
      ...none,
      integration: true,
      app_checks: true,
      app_deploy: true,
      cache: true,
    },
  ],
  [
    "lint config",
    ["biome.json"],
    { ...none, integration: true, codeql: true, app_checks: true },
  ],
  [
    "Dockerfile",
    ["Dockerfile"],
    { ...none, app_image: true, app_deploy: true, cache: true },
  ],
  [
    ".dockerignore",
    [".dockerignore"],
    { ...none, app_image: true, app_deploy: true, cache: true },
  ],
  [
    "standalone build script",
    ["scripts/build-standalone.sh"],
    {
      ...none,
      integration: true,
      codeql: true,
      app_checks: true,
      app_image: true,
      app_deploy: true,
      cache: true,
    },
  ],
  [
    "image smoke test scripts",
    ["scripts/smoke-image.sh", "scripts/check-health.sh"],
    {
      ...none,
      integration: true,
      codeql: true,
      app_checks: true,
      app_image: true,
    },
  ],
  [
    "other scripts",
    ["scripts/deploy-production.sh"],
    { ...none, integration: true, codeql: true, app_checks: true },
  ],
  [
    "redirect service",
    ["services/redirect/src/server.ts"],
    { ...none, codeql: true, redirect: true },
  ],
  [
    "redirect npm bump",
    ["services/redirect/package.json", "services/redirect/pnpm-lock.yaml"],
    { ...none, codeql: true, redirect: true, cache: true },
  ],
  [
    "redirect Docker bump",
    ["services/redirect/Dockerfile"],
    { ...none, codeql: true, redirect: true },
  ],
  [
    "app npm bump",
    ["package.json", "pnpm-lock.yaml"],
    {
      ...none,
      integration: true,
      codeql: true,
      app_checks: true,
      app_image: true,
      app_deploy: true,
      cache: true,
    },
  ],
  [
    "image inputs",
    ["prisma/schema.prisma", "next.config.ts"],
    {
      ...none,
      integration: true,
      codeql: true,
      app_checks: true,
      app_image: true,
      app_deploy: true,
      cache: true,
    },
  ],
  ["devserver workflow", [".github/workflows/devserver.yaml"], every],
  ["deploy workflow", [".github/workflows/deploy-cloud-run.yaml"], every],
  ["production workflow", [".github/workflows/production.yaml"], every],
  ["path script", [".github/scripts/changed-paths.sh"], every],
  ["narrow check", [".github/scripts/can-narrow.sh"], every],
  ["composite action", [".github/actions/setup-pnpm/action.yml"], every],
])("%s", (_name, files, expected) => {
  expect(jobsFor(...files)).toEqual(expected);
});

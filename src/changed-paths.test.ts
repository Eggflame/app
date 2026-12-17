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
  tooling: false,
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
  tooling: true,
  integration: true,
  app_image: true,
  app_deploy: true,
  redirect: true,
  cache: true,
  codeql: true,
};

it.each([
  ["docs only", ["docs/roadmap.md", "README.md"], { ...none, tooling: true }],
  [
    "a tooling test at the src root",
    ["src/shift-traffic.test.ts"],
    { ...none, tooling: true, integration: true, app_checks: true },
  ],
  [
    "the unit test setup",
    ["src/test/setup.ts"],
    {
      ...none,
      tooling: true,
      integration: true,
      app_checks: true,
      app_deploy: true,
      cache: true,
    },
  ],
  [
    "app code at the src root",
    ["src/proxy.ts", "public/logo.svg", "lint/no-foo.grit"],
    {
      ...none,
      integration: true,
      codeql: true,
      app_checks: true,
      app_deploy: true,
      cache: true,
    },
  ],
  [
    "dependabot config",
    [".github/dependabot.yml"],
    { ...none, tooling: true, workflows: true },
  ],
  [
    "zizmor config",
    [".github/zizmor.yml"],
    { ...none, tooling: true, workflows: true },
  ],
  [
    "actionlint config",
    [".github/actionlint.yaml"],
    { ...none, tooling: true, workflows: true },
  ],
  [
    "scanner versions",
    [".github/scripts/install-tool.sh"],
    { ...none, tooling: true, workflows: true, codeql: true },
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
  [
    "e2e specs",
    ["tests/e2e/login.spec.ts"],
    { ...none, tooling: true, app_checks: true },
  ],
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
    {
      ...none,
      tooling: true,
      integration: true,
      codeql: true,
      app_checks: true,
    },
  ],
  [
    "Dockerfile",
    ["Dockerfile"],
    { ...none, tooling: true, app_image: true, app_deploy: true, cache: true },
  ],
  [
    ".dockerignore",
    [".dockerignore"],
    { ...none, tooling: true, app_image: true, app_deploy: true, cache: true },
  ],
  [
    "standalone build script",
    ["scripts/build-standalone.sh"],
    {
      ...none,
      tooling: true,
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
      tooling: true,
      integration: true,
      codeql: true,
      app_checks: true,
      app_image: true,
    },
  ],
  [
    "other scripts",
    ["scripts/deploy-production.sh"],
    {
      ...none,
      tooling: true,
      integration: true,
      codeql: true,
      app_checks: true,
    },
  ],
  [
    "redirect service",
    ["services/redirect/src/server.ts"],
    { ...none, tooling: true, codeql: true, redirect: true },
  ],
  [
    "redirect npm bump",
    ["services/redirect/package.json", "services/redirect/pnpm-lock.yaml"],
    { ...none, tooling: true, codeql: true, redirect: true, cache: true },
  ],
  [
    "redirect Docker bump",
    ["services/redirect/Dockerfile"],
    { ...none, tooling: true, codeql: true, redirect: true },
  ],
  [
    "app npm bump",
    ["package.json", "pnpm-lock.yaml"],
    {
      ...none,
      tooling: true,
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
      tooling: true,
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

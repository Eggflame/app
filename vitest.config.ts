import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const TOOLING_TESTS_AT_SRC_ROOT = [
  "src/changed-paths.test.ts",
  "src/ci-caches.test.ts",
  "src/ci-gate.test.ts",
  "src/drill.test.ts",
  "src/find-labeled-image.test.ts",
  "src/find-pr-image.test.ts",
  "src/find-tested-image.test.ts",
  "src/is-hotfix.test.ts",
  "src/rollback-traffic.test.ts",
  "src/rolled-back-release.test.ts",
  "src/serving-commit.test.ts",
  "src/serving-revision.test.ts",
  "src/shift-traffic.test.ts",
  "src/sweep-previews.test.ts",
  "src/versions.test.ts",
];

export default defineConfig({
  resolve: {
    tsconfigPaths: true,
    alias: {
      "server-only": fileURLToPath(
        new URL("./tests/fakes/server-only.ts", import.meta.url),
      ),
    },
  },
  test: {
    environment: "node",
    isolate: false,
    setupFiles: ["src/test/setup.ts"],
    pool: "threads",
    projects: [
      {
        extends: true,
        test: {
          name: "app",
          include: [
            "src/*/**/*.{test,spec}.{ts,tsx}",
            "src/*.{test,spec}.{ts,tsx}",
            "tests/contract/guard.test.ts",
            "tests/fakes/**/*.test.ts",
            "lint/**/*.test.ts",
          ],
          exclude: TOOLING_TESTS_AT_SRC_ROOT,
        },
      },
      {
        extends: true,
        test: {
          name: "tooling",
          include: [
            ...TOOLING_TESTS_AT_SRC_ROOT,
            "tests/isolation/*.test.ts",
            "tests/setup/**/*.test.ts",
            "tests/sandbox/**/*.test.ts",
            "scripts/**/*.test.ts",
          ],
        },
      },
    ],
  },
});

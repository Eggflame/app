import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const APP_TESTS_AT_SRC_ROOT = [
  "src/docs.test.ts",
  "src/instrumentation.test.ts",
  "src/prisma-engine.test.ts",
  "src/proxy.property.test.ts",
  "src/suppressions.test.ts",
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
            ...APP_TESTS_AT_SRC_ROOT,
            "tests/contract/guard.test.ts",
            "tests/fakes/**/*.test.ts",
            "lint/**/*.test.ts",
          ],
        },
      },
      {
        extends: true,
        test: {
          name: "tooling",
          include: [
            "src/*.{test,spec}.{ts,tsx}",
            "tests/isolation/*.test.ts",
            "tests/setup/**/*.test.ts",
            "tests/sandbox/**/*.test.ts",
            "scripts/**/*.test.ts",
          ],
          exclude: APP_TESTS_AT_SRC_ROOT,
        },
      },
    ],
  },
});

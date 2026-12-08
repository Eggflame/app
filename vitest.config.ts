import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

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
    maxWorkers: process.env.CI ? "100%" : undefined,
    include: [
      "src/**/*.{test,spec}.{ts,tsx}",
      "tests/contract/guard.test.ts",
      "tests/fakes/**/*.test.ts",
      "tests/isolation/*.test.ts",
      "tests/setup/**/*.test.ts",
      "tests/sandbox/**/*.test.ts",
      "scripts/**/*.test.ts",
    ],
  },
});

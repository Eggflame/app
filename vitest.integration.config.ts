import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { inCI } from "./tests/setup/ci";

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
    name: "integration",
    environment: "node",
    include: ["tests/integration/**/*.integration.test.ts"],
    globalSetup: ["tests/integration/global-setup.ts"],
    setupFiles: ["tests/integration/setup.ts"],
    maxWorkers: inCI() ? undefined : 2,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});

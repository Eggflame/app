import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/**
 * The repo's vitest.config.ts only includes `src/**`; this config exists so
 * the fake's own test can run without touching that file:
 *
 *   pnpm exec vitest run --config tests/fakes/vitest.config.ts
 */
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  test: {
    environment: "node",
    include: ["**/*.test.ts"],
  },
});

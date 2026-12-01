import { fileURLToPath } from "node:url";
import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [tsconfigPaths()],
  resolve: {
    alias: {
      "server-only": fileURLToPath(
        new URL("./tests/fakes/server-only.ts", import.meta.url),
      ),
    },
  },
  test: {
    environment: "node",
    pool: "threads",
    include: [
      "src/**/*.{test,spec}.{ts,tsx}",
      "tests/fakes/**/*.test.ts",
      "tests/setup/**/*.test.ts",
    ],
  },
});

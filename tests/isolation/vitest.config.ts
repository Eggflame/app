import { defineConfig } from "vitest/config";
import base from "../../vitest.config";

const { projects: _projects, ...unitTest } = base.test ?? {};

export default defineConfig({
  ...base,
  test: {
    ...unitTest,
    include: ["tests/isolation/fixtures/*.leak.ts"],
    maxWorkers: 1,
  },
});

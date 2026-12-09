import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");

it("ships the Prisma engine that the Dockerfile names", () => {
  const dockerfile = readFileSync(path.join(ROOT, "Dockerfile"), "utf8");
  const engine = /^ENV PRISMA_QUERY_ENGINE_LIBRARY=\/app\/(\S+)$/m.exec(
    dockerfile,
  )?.[1];

  expect(
    engine,
    "Set ENV PRISMA_QUERY_ENGINE_LIBRARY in the Dockerfile to the engine under /app/.",
  ).toBeDefined();
  expect(
    existsSync(path.join(ROOT, engine ?? "")),
    `pnpm db:generate did not write ${engine}. Make the Dockerfile path match a file in generated/prisma, and keep its target in binaryTargets of prisma/schema.prisma.`,
  ).toBe(true);
});

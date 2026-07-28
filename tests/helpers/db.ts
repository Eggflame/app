/**
 * The test-side database handle.
 *
 * Specs and helpers write through this client instead of importing
 * `@/lib/prisma`, which would drag the app's env-parsing side effects into the
 * Playwright process. The generated `client.ts` entry point uses `import.meta`,
 * which Playwright's CommonJS transpiler rejects, so the client class comes
 * from the generated CJS factory instead.
 */

import path from "node:path";
import { getPrismaClientClass } from "../../generated/prisma/internal/class";
import { DATABASE_URL } from "../setup/sandbox";

const PrismaClient = getPrismaClientClass(
  path.join(__dirname, "../../generated/prisma"),
);

export const prisma = new PrismaClient({ datasourceUrl: DATABASE_URL });

export const disconnectTestDb = () => prisma.$disconnect();

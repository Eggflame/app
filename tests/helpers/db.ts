/**
 * The test-side database handle.
 *
 * Specs and helpers write through this client instead of importing
 * `@/lib/prisma`, which would drag the app's env-parsing side effects into the
 * Playwright process. The relative import (not the `@/generated` alias) keeps
 * it resolvable under Playwright's own transpiler.
 */

import { PrismaClient } from "../../generated/prisma/client";
import { DATABASE_URL } from "../setup/sandbox";

export const prisma = new PrismaClient({ datasourceUrl: DATABASE_URL });

export const disconnectTestDb = () => prisma.$disconnect();

/**
 * Seeds the e2e admin. Runs as a child process of `tests/setup/server.ts` with
 * the sandbox env, so the app modules `seedAdmin` imports see the sandbox
 * values, not the developer's shell.
 */

import { seedAdmin } from "../helpers/admin";
import { ADMIN_EMAIL } from "./sandbox";

seedAdmin()
  .then(() => {
    console.log(`[e2e] seeded admin ${ADMIN_EMAIL}`);
    process.exit(0);
  })
  .catch((error) => {
    console.error("[e2e] admin seeding failed", error);
    process.exit(1);
  });

import { disconnectTestDb, getTestDb } from "./db";

export async function cleanup() {
  if (!process.env.TEST_DATABASE_URL) {
    throw new Error("TEST_DATABASE_URL is not set");
  }

  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

  const db = getTestDb();

  // Delete children before parents to avoid FK violations
  await db.deliverable.deleteMany();
  await db.campaign.deleteMany();
  await Promise.all([
    db.apikey.deleteMany(),
    db.invitation.deleteMany(),
    db.member.deleteMany(),
    db.session.deleteMany(),
    db.account.deleteMany(),
    db.verification.deleteMany(),
  ]);
  await db.organization.deleteMany();
  await db.user.deleteMany();

  await disconnectTestDb();

  console.log("[cleanup] Test database cleaned up");
}

// Self-invoking main for standalone execution via tsx
cleanup().catch((err) => {
  console.error(err);
  process.exit(1);
});

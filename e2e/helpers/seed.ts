import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { ObjectId } from "bson";
import { startStripeMock, stopStripeMock } from "../mocks/server";
import { disconnectTestDb, getTestDb } from "./db";

export async function seed() {
  if (!process.env.TEST_DATABASE_URL) {
    throw new Error("TEST_DATABASE_URL is not set");
  }

  // Set DATABASE_URL before importing auth — auth creates its own Prisma
  // adapter internally, and it reads DATABASE_URL at import time
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;

  // Start MSW so Stripe calls during seeding (e.g. auth hooks) are mocked
  startStripeMock();

  const { auth } = await import("../../src/lib/auth");
  const db = getTestDb();

  // Clear all collections (children before parents to avoid FK violations)
  await db.channel.deleteMany();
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

  // Create admin user
  const { user: adminUser } = await auth.api.createUser({
    body: {
      name: "Admin User",
      email: "admin@test.com",
      password: "Test123!",
      role: "admin",
    },
  });

  await auth.api.createOrganization({
    body: {
      name: "Admin Organization",
      slug: "admin-org",
      userId: adminUser.id,
      type: "brand",
    },
  });

  // Create brand user
  const { user: brandUser } = await auth.api.createUser({
    body: {
      name: "Brand User",
      email: "brand@test.com",
      password: "Test123!",
      role: "user",
    },
  });

  const brandOrg = await auth.api.createOrganization({
    body: {
      name: "Test Brand",
      slug: "test-brand",
      userId: brandUser.id,
      type: "brand",
    },
  });

  if (!brandOrg) throw new Error("Failed to create brand organization");

  // Mark brand org onboarding complete
  await db.organization.update({
    where: { id: brandOrg.id },
    data: { onboardingComplete: true, approvalStatus: "approved" },
  });

  // Create creator user
  const { user: creatorUser } = await auth.api.createUser({
    body: {
      name: "Creator User",
      email: "creator@test.com",
      password: "Test123!",
      role: "user",
    },
  });

  const creatorOrg = await auth.api.createOrganization({
    body: {
      name: "Test Creator",
      slug: "test-creator",
      userId: creatorUser.id,
      type: "creator",
    },
  });

  if (!creatorOrg) throw new Error("Failed to create creator organization");

  // Mark creator org onboarding complete
  await db.organization.update({
    where: { id: creatorOrg.id },
    data: { onboardingComplete: true, approvalStatus: "approved" },
  });

  // Create onboarding brand user (incomplete onboarding)
  const { user: onboardingBrandUser } = await auth.api.createUser({
    body: {
      name: "Onboarding Brand",
      email: "onboarding-brand@test.com",
      password: "Test123!",
      role: "user",
    },
  });

  const onboardingBrandOrg = await auth.api.createOrganization({
    body: {
      name: "Onboarding Brand Org",
      slug: "onboarding-brand",
      userId: onboardingBrandUser.id,
      type: "brand",
    },
  });

  if (!onboardingBrandOrg)
    throw new Error("Failed to create onboarding brand organization");

  // Create onboarding creator user (incomplete onboarding)
  const { user: onboardingCreatorUser } = await auth.api.createUser({
    body: {
      name: "Onboarding Creator",
      email: "onboarding-creator@test.com",
      password: "Test123!",
      role: "user",
    },
  });

  const onboardingCreatorOrg = await auth.api.createOrganization({
    body: {
      name: "Onboarding Creator Org",
      slug: "onboarding-creator",
      userId: onboardingCreatorUser.id,
      type: "creator",
    },
  });

  if (!onboardingCreatorOrg)
    throw new Error("Failed to create onboarding creator organization");

  // Create an API key for the brand user (for API tests)
  const apiKey = await auth.api.createApiKey({
    body: {
      name: "Test API Key",
      userId: new ObjectId(brandUser.id),
      permissions: {
        campaigns: ["all"],
        deliverables: ["all"],
        channels: ["all"],
        organizations: ["all"],
        users: ["all"],
      },
    },
  });

  // Also create a read-only API key for scope tests
  const readOnlyApiKey = await auth.api.createApiKey({
    body: {
      name: "Read Only API Key",
      userId: new ObjectId(brandUser.id),
      permissions: {
        campaigns: ["read"],
      },
    },
  });

  stopStripeMock();
  await disconnectTestDb();

  console.log("[seed] Test database seeded successfully");
  console.log(`[seed] API Key (full): ${apiKey.key}`);
  console.log(`[seed] API Key (read-only): ${readOnlyApiKey.key}`);

  // Write seed data to a file so tests can read API keys
  const authDir = path.join(__dirname, "..", ".auth");
  mkdirSync(authDir, { recursive: true });
  writeFileSync(
    path.join(authDir, "seed-data.json"),
    JSON.stringify({
      apiKey: apiKey.key,
      readOnlyApiKey: readOnlyApiKey.key,
      brandOrgId: brandOrg.id,
    }),
  );

  return {
    adminUser,
    brandUser,
    creatorUser,
    brandOrg,
    creatorOrg,
    apiKey: apiKey.key,
    readOnlyApiKey: readOnlyApiKey.key,
  };
}

// Self-invoking main for standalone execution via tsx
seed().catch((err) => {
  console.error(err);
  process.exit(1);
});

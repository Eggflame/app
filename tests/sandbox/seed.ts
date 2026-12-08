import { mkdir, writeFile } from "node:fs/promises";
import { z } from "zod";
import { FakeStripeClient } from "../fakes";
import { signInAsAdmin, signInWithEmail } from "../helpers/auth";
import { prisma } from "../helpers/db";
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  BASE_URL,
  DATABASE_URL,
  FAKE_SERVICES_URL,
  SHORT_LINK_BASE_URL,
} from "../setup/sandbox";
import { BRAND_DEMO_EMAIL, BRAND_DEMO_PASSWORD } from "./brand-demo";
import { CREATOR_DEMO_EMAIL, CREATOR_DEMO_PASSWORD } from "./creator-demo";
import { DEMO_FILE, SANDBOX_DIR } from "./paths";
import { waitUntilAnswers } from "./process";
import { isScenarioName, scenarios } from "./scenarios";

const collectionList = z.object({
  cursor: z.object({
    firstBatch: z.array(z.object({ name: z.string(), type: z.string() })),
  }),
});

const emptyDatabase = async () => {
  const listing = collectionList.parse(
    await prisma.$runCommandRaw({ listCollections: 1, nameOnly: true }),
  );
  const collections = listing.cursor.firstBatch.filter(
    ({ name, type }) => type === "collection" && !name.startsWith("system."),
  );
  for (const { name } of collections) {
    await prisma.$runCommandRaw({
      delete: name,
      deletes: [{ q: {}, limit: 0 }],
    });
  }
};

const main = async () => {
  const scenario = process.argv[2] ?? "default";
  if (!isScenarioName(scenario)) {
    throw new Error(
      `unknown scenario "${scenario}", expected one of: ${Object.keys(scenarios).join(", ")}`,
    );
  }

  const stripe = new FakeStripeClient();
  await emptyDatabase();
  await stripe.reset();
  const seeded = await scenarios[scenario](stripe);

  await waitUntilAnswers(`${BASE_URL}/login`, 180_000);
  const [adminCookies, brandCookies, creatorCookies] = await Promise.all([
    signInAsAdmin(),
    signInWithEmail(BRAND_DEMO_EMAIL, BRAND_DEMO_PASSWORD),
    signInWithEmail(CREATOR_DEMO_EMAIL, CREATOR_DEMO_PASSWORD),
  ]);
  const session = adminCookies.find(({ name }) =>
    name.includes("session_token"),
  );
  if (!session) {
    throw new Error("admin sign-in returned no session cookie");
  }
  const brandSession = brandCookies.find(({ name }) =>
    name.includes("session_token"),
  );
  if (!brandSession) {
    throw new Error("brand sign-in returned no session cookie");
  }

  const creatorSession = creatorCookies.find(({ name }) =>
    name.includes("session_token"),
  );
  if (!creatorSession) {
    throw new Error("creator sign-in returned no session cookie");
  }

  const demo = {
    baseUrl: BASE_URL,
    fakeServicesUrl: FAKE_SERVICES_URL,
    shortLinkBaseUrl: SHORT_LINK_BASE_URL,
    databaseUrl: DATABASE_URL,
    scenario,
    personas: {
      admin: {
        email: ADMIN_EMAIL,
        password: ADMIN_PASSWORD,
        cookie: session,
        landing: "/admin",
      },
      brand: {
        email: BRAND_DEMO_EMAIL,
        password: BRAND_DEMO_PASSWORD,
        cookie: brandSession,
        landing: "/brand",
      },
      creator: {
        email: CREATOR_DEMO_EMAIL,
        password: CREATOR_DEMO_PASSWORD,
        cookie: creatorSession,
        landing: "/creator",
      },
    },
    seeded,
  };

  await mkdir(SANDBOX_DIR, { recursive: true });
  await writeFile(DEMO_FILE, `${JSON.stringify(demo, null, 2)}\n`);
  console.log(`[sandbox] seeded scenario "${scenario}"`);
};

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("[sandbox] seeding failed", error);
    process.exit(1);
  });

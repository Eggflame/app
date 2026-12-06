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
import { DEMO_FILE, SANDBOX_DIR } from "./paths";
import { waitUntilAnswers } from "./process";
import { isScenarioName, scenarios } from "./scenarios";

const collectionList = z.object({
  cursor: z.object({
    firstBatch: z.array(z.object({ name: z.string(), type: z.string() })),
  }),
});

const findBatch = z.object({
  cursor: z.object({ firstBatch: z.array(z.record(z.string(), z.unknown())) }),
});

const listCollections = async () => {
  const listing = collectionList.parse(
    await prisma.$runCommandRaw({ listCollections: 1, nameOnly: true }),
  );
  return listing.cursor.firstBatch.filter(
    ({ name, type }) => type === "collection" && !name.startsWith("system."),
  );
};

const emptyDatabase = async () => {
  for (const { name } of await listCollections()) {
    await prisma.$runCommandRaw({
      delete: name,
      deletes: [{ q: {}, limit: 0 }],
    });
  }
};

const realNow = () => performance.timeOrigin + performance.now();

const extendedDate = z.object({
  $date: z.union([z.string(), z.object({ $numberLong: z.string() })]),
});

const moveDates = async (from: number, to: number, now: number) => {
  const visit = (
    value: unknown,
    onDate: (time: number) => unknown,
  ): unknown => {
    const date = extendedDate.safeParse(value);
    if (date.success) {
      const raw = date.data.$date;
      const time =
        typeof raw === "string" ? Date.parse(raw) : Number(raw.$numberLong);
      return time < from || time > to ? value : onDate(time);
    }
    if (Array.isArray(value)) return value.map((inner) => visit(inner, onDate));
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value).map(([key, inner]) => [
          key,
          visit(inner, onDate),
        ]),
      );
    }
    return value;
  };

  const collections = await Promise.all(
    (await listCollections()).map(async ({ name }) => ({
      name,
      documents: findBatch.parse(
        await prisma.$runCommandRaw({
          find: name,
          filter: {},
          batchSize: 100_000,
        }),
      ).cursor.firstBatch,
    })),
  );

  const times = new Set<number>();
  for (const { documents } of collections) {
    for (const document of documents)
      visit(document, (time) => times.add(time));
  }
  const sorted = [...times].sort((a, b) => a - b);
  const moved = new Map(
    sorted.map((time, rank) => [time, now - (sorted.length - rank)]),
  );

  for (const { name, documents } of collections) {
    if (documents.length === 0) continue;
    await prisma.$runCommandRaw({
      update: name,
      updates: documents.map((document) => ({
        q: { _id: document._id },
        u: visit(document, (time) => ({
          $date: new Date(moved.get(time) ?? time).toISOString(),
        })),
      })),
    } as Parameters<typeof prisma.$runCommandRaw>[0]);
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
  const seedStartedAt = realNow();
  const seeded = await scenarios[scenario](stripe);
  const now = process.env.SANDBOX_NOW;
  if (now) await moveDates(seedStartedAt, realNow(), Date.parse(now));

  await waitUntilAnswers(`${BASE_URL}/login`, 180_000);
  const [adminCookies, brandCookies] = await Promise.all([
    signInAsAdmin(),
    signInWithEmail(BRAND_DEMO_EMAIL, BRAND_DEMO_PASSWORD),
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

  const demo = {
    baseUrl: BASE_URL,
    fakeServicesUrl: FAKE_SERVICES_URL,
    shortLinkBaseUrl: SHORT_LINK_BASE_URL,
    databaseUrl: DATABASE_URL,
    scenario,
    now: now ?? null,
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

import { afterAll, beforeEach, vi } from "vitest";
import { resetActor } from "@/test/actor";
import { startFakeServices } from "../fakes";
import { afterReplySettled } from "./after-reply";
import {
  createDatabase,
  dropDatabase,
  integrationEnv,
  refillDatabase,
} from "./env";
import { forgetSessions, prepareAdminSession } from "./session";
import { fake } from "./stripe";

vi.mock("next/headers", async () => {
  const session = await import("./session");
  return {
    headers: session.requestHeaders,
    cookies: session.requestCookies,
  };
});

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (await import("./after-reply")).after,
}));

vi.mock("next/cache", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/cache")>()),
  revalidatePath: () => undefined,
  revalidateTag: () => undefined,
}));

for (const key of Object.keys(process.env)) {
  if (key.startsWith("SCW_")) delete process.env[key];
}
const services = await startFakeServices(0);
fake.use(services);
Object.assign(process.env, integrationEnv(services.url));
await createDatabase();

beforeEach(async () => {
  await afterReplySettled();
  resetActor();
  forgetSessions();
  services.reset();
  await refillDatabase();
  await prepareAdminSession();
});

afterAll(async () => {
  const { db } = await import("@/lib/prisma");
  await db.$disconnect();
  await services.stop();
  await dropDatabase();
});

import { PrismaClient } from "@/generated/prisma/client";

let client: PrismaClient | undefined;

export function getTestDb(): PrismaClient {
  if (!process.env.TEST_DATABASE_URL) {
    throw new Error("TEST_DATABASE_URL is not set");
  }

  if (!client) {
    client = new PrismaClient({
      datasourceUrl: process.env.TEST_DATABASE_URL,
    });
  }

  return client;
}

export async function disconnectTestDb() {
  if (client) {
    await client.$disconnect();
    client = undefined;
  }
}

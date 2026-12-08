import { PrismaClient } from "@/generated/prisma/client";
import "dotenv/config";
import { logger } from "@/lib/logger";
import { slowQueryFields } from "@/lib/slow-query";

const globalForPrisma = global as unknown as {
  prisma: PrismaClient | undefined;
};

let prismaInstance: PrismaClient | undefined;

function createClient() {
  const client = new PrismaClient({
    log: ["warn", "error", { emit: "event", level: "query" }],
  });
  client.$on("query", (event) => {
    const fields = slowQueryFields(event);
    if (fields) logger.warn(fields, "Slow database command");
  });
  return client;
}

function getPrismaClient() {
  if (process.env.NODE_ENV === "production") {
    if (!prismaInstance) {
      prismaInstance = createClient();
    }
    return prismaInstance;
  } else {
    if (!globalForPrisma.prisma) {
      globalForPrisma.prisma = createClient();
    }
    return globalForPrisma.prisma;
  }
}

export const db = new Proxy({} as PrismaClient, {
  get(_target, prop, receiver) {
    const client = getPrismaClient();
    const value = Reflect.get(client, prop, receiver);
    if (typeof value === "function") {
      return value.bind(client);
    }
    return value;
  },
});

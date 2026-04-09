import { PrismaClient } from "@/generated/prisma/client";
import "dotenv/config";

const globalForPrisma = global as unknown as {
  prisma: PrismaClient | undefined;
};

let prismaInstance: PrismaClient | undefined;

function getPrismaClient() {
  const logOptions =
    process.env.NODE_ENV === "development"
      ? { log: ["query" as const, "warn" as const, "error" as const] }
      : { log: ["warn" as const, "error" as const] };

  if (process.env.NODE_ENV === "production") {
    if (!prismaInstance) {
      prismaInstance = new PrismaClient(logOptions);
    }
    return prismaInstance;
  } else {
    if (!globalForPrisma.prisma) {
      globalForPrisma.prisma = new PrismaClient(logOptions);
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

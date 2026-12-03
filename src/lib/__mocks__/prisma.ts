import { vi } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";

type Delegate = Record<string, ReturnType<typeof vi.fn>>;

const delegate = () =>
  new Proxy({} as Delegate, {
    get(target, key) {
      if (typeof key !== "string") return undefined;
      if (!(key in target)) {
        target[key] = vi.fn();
      }
      return target[key];
    },
  });

const delegates: Record<string, Delegate> = {};

const client = new Proxy({} as Record<string, unknown>, {
  get(_target, key) {
    if (typeof key !== "string") return undefined;
    if (key === "$transaction") return $transaction;
    if (key === "$runCommandRaw") return $runCommandRaw;
    if (!(key in delegates)) {
      delegates[key] = delegate();
    }
    return delegates[key];
  },
});

const $runCommandRaw = vi.fn();

const $transaction = vi.fn(async (arg: unknown) =>
  typeof arg === "function"
    ? await (arg as (tx: unknown) => Promise<unknown>)(client)
    : await Promise.all(arg as unknown[]),
);

export function calledPrismaMethods(): string[] {
  return Object.entries(delegates).flatMap(([model, methods]) =>
    Object.entries(methods)
      .filter(([, fn]) => fn.mock.calls.length > 0)
      .map(([method]) => `${model}.${method}`),
  );
}

export const db = client as unknown as PrismaClient;

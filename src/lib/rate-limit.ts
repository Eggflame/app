import type { BetterAuthRateLimitStorage } from "better-auth";
import { db } from "@/lib/prisma";

const COLLECTION = "rateLimit";
const DUPLICATE_KEY = 11000;

type Count = number | { $numberLong: string } | { $numberInt: string };

interface FindAndModifyResult {
  value: { count: Count; resetAt: Count };
}

const toNumber = (value: Count): number =>
  typeof value === "number"
    ? value
    : Number("$numberLong" in value ? value.$numberLong : value.$numberInt);

const isDuplicateKey = (error: unknown): boolean =>
  error instanceof Error && error.message.includes(`E${DUPLICATE_KEY}`);

async function hit(key: string, windowMs: number, now: number) {
  const open = { $gt: ["$resetAt", now] };
  const command = {
    findAndModify: COLLECTION,
    query: { _id: key },
    update: [
      {
        $set: {
          count: { $cond: [open, { $add: ["$count", 1] }, 1] },
          resetAt: { $cond: [open, "$resetAt", now + windowMs] },
        },
      },
    ],
    upsert: true,
    new: true,
  };
  try {
    return (await db.$runCommandRaw(command)) as unknown as FindAndModifyResult;
  } catch (error) {
    if (!isDuplicateKey(error)) throw error;
    return (await db.$runCommandRaw(command)) as unknown as FindAndModifyResult;
  }
}

async function deleteExpired(now: number): Promise<void> {
  await db.$runCommandRaw({
    delete: COLLECTION,
    deletes: [{ q: { resetAt: { $lte: now } }, limit: 0 }],
  });
}

/**
 * Records a hit against `key` in the database every server instance shares, and returns whether
 * it is allowed under the given limit and window. Fixed window: the count resets `windowMs` after
 * the first hit in a window.
 */
export async function rateLimit(
  key: string,
  { limit, windowMs }: { limit: number; windowMs: number },
  now: number = Date.now(),
): Promise<{ allowed: boolean; retryAfterMs: number }> {
  const { value } = await hit(key, windowMs, now);
  const count = toNumber(value.count);
  if (count === 1) await deleteExpired(now);
  return {
    allowed: count <= limit,
    retryAfterMs: Math.max(0, toNumber(value.resetAt) - now),
  };
}

export const rateLimitStorage: BetterAuthRateLimitStorage = {
  consume: async (key, rule) => {
    const { allowed, retryAfterMs } = await rateLimit(key, {
      limit: rule.max,
      windowMs: rule.window * 1000,
    });
    return {
      allowed,
      retryAfter: allowed ? null : Math.ceil(retryAfterMs / 1000),
    };
  },
};

import { randomUUID } from "node:crypto";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { rateLimit } from "@/lib/rate-limit";
import { withMongo } from "../env";

const limits = fc.record({
  limit: fc.integer({ min: 1, max: 6 }),
  windowMs: fc.integer({ min: 1, max: 60_000 }),
});

const hit = fc.record({
  key: fc.constantFrom("login:a@x.io", "login:b@x.io", "reset:a@x.io", ""),
  advance: fc.oneof(
    fc.constant(0),
    fc.integer({ min: 0, max: 1_000 }),
    fc.integer({ min: 0, max: 120_000 }),
  ),
  edge: fc.constantFrom("none", "none", "end", "before"),
});

async function storedKeys(prefix: string): Promise<string[]> {
  return await withMongo(async (client) => {
    const rows = await client
      .db()
      .collection<{ _id: string }>("rateLimit")
      .find({ _id: { $regex: `^${prefix}` } })
      .toArray();
    return rows.map((row) => row._id).sort();
  });
}

describe("rateLimit model", () => {
  it("allows the first `limit` hits of a window per key, refuses the rest, and opens a new window once it ends", async () => {
    await fc.assert(
      fc.asyncProperty(
        limits,
        fc.array(hit, { maxLength: 30 }),
        async (options, hits) => {
          const run = randomUUID();
          const model = new Map<string, { start: number; count: number }>();
          let now = 0;

          for (const { key, advance, edge } of hits) {
            const current = model.get(key);
            const end = current ? current.start + options.windowMs : 0;
            const target = edge === "end" ? end : end - 1;
            now = edge !== "none" && target >= now ? target : now + advance;
            const open = current && now < current.start + options.windowMs;
            const next = open
              ? { start: current.start, count: current.count + 1 }
              : { start: now, count: 1 };
            model.set(key, next);

            const { allowed } = await rateLimit(`${run}${key}`, options, now);
            expect(allowed).toBe(next.count <= options.limit);
          }
        },
      ),
      { numRuns: 30 },
    );
  });

  it("leaves every other key alone when one key is refused", async () => {
    await fc.assert(
      fc.asyncProperty(
        limits,
        fc.integer({ min: 1, max: 10 }),
        fc.uniqueArray(fc.emailAddress(), { minLength: 2, maxLength: 5 }),
        async (options, extra, emails) => {
          const run = randomUUID();
          const [blocked, ...others] = emails;

          for (let i = 0; i < options.limit + extra; i += 1) {
            await rateLimit(`${run}login:${blocked}`, options, 0);
          }

          expect(
            (await rateLimit(`${run}login:${blocked}`, options, 0)).allowed,
          ).toBe(false);
          for (const other of others) {
            expect(
              (await rateLimit(`${run}login:${other}`, options, 0)).allowed,
            ).toBe(true);
          }
        },
      ),
      { numRuns: 20 },
    );
  });

  it("deletes exactly the expired keys when a new window opens", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 2, max: 60_000 }),
        fc.array(fc.integer({ min: 0, max: 60_000 }), {
          minLength: 1,
          maxLength: 20,
        }),
        fc.integer({ min: 0, max: 120_000 }),
        async (windowMs, starts, at) => {
          const run = randomUUID();
          const options = { limit: 3, windowMs };
          const sorted = [...starts].sort((a, b) => a - b);
          for (const [i, start] of sorted.entries()) {
            await rateLimit(`${run}spray-${i}`, options, start);
          }
          const now = sorted[sorted.length - 1] + at;
          await rateLimit(`${run}after-spray`, options, now);

          const live = sorted
            .map((start, i) => ({ start, key: `${run}spray-${i}` }))
            .filter(({ start }) => now < start + windowMs)
            .map(({ key }) => key);
          expect(await storedKeys(run)).toEqual(
            [...live, `${run}after-spray`].sort(),
          );
        },
      ),
      { numRuns: 20 },
    );
  });
});

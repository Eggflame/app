import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";

const SWEEP_AT = 10_000;

async function freshLimiter() {
  vi.resetModules();
  return await import("@/lib/rate-limit");
}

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

describe("rateLimit model", () => {
  it("allows the first `limit` hits of a window per key, refuses the rest, and opens a new window once it ends", async () => {
    await fc.assert(
      fc.asyncProperty(
        limits,
        fc.array(hit, { maxLength: 60 }),
        async (options, hits) => {
          const { rateLimit } = await freshLimiter();
          const model = new Map<string, { start: number; count: number }>();
          let now = 0;

          for (const { key, advance, edge } of hits) {
            const current = model.get(key);
            const end = current ? current.start + options.windowMs : 0;
            const target = edge === "end" ? end : end - 1;
            now = edge !== "none" && target >= now ? target : now + advance;
            const window = model.get(key);
            const open = window && now < window.start + options.windowMs;
            const next = open
              ? { start: window.start, count: window.count + 1 }
              : { start: now, count: 1 };
            model.set(key, next);

            expect(rateLimit(key, options, now)).toEqual({
              allowed: next.count <= options.limit,
            });
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it("leaves every other key alone when one key is refused", async () => {
    await fc.assert(
      fc.asyncProperty(
        limits,
        fc.integer({ min: 1, max: 20 }),
        fc.uniqueArray(fc.emailAddress(), { minLength: 2, maxLength: 5 }),
        async (options, extra, emails) => {
          const { rateLimit } = await freshLimiter();
          const [blocked, ...others] = emails;

          for (let i = 0; i < options.limit + extra; i += 1) {
            rateLimit(`login:${blocked}`, options, 0);
          }

          expect(rateLimit(`login:${blocked}`, options, 0).allowed).toBe(false);
          for (const other of others) {
            expect(rateLimit(`login:${other}`, options, 0).allowed).toBe(true);
          }
        },
      ),
      { numRuns: 100 },
    );
  });

  it("drops exactly the expired keys when a new window opens at the sweep threshold", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: SWEEP_AT, max: SWEEP_AT + 40 }),
        fc.integer({ min: 2, max: 60_000 }),
        fc.integer({ min: 0, max: 60_000 }),
        fc.integer({ min: 0, max: 120_000 }),
        async (keys, windowMs, spread, at) => {
          const { rateLimit, trackedKeyCount } = await freshLimiter();
          const options = { limit: 3, windowMs };
          const last = Math.min(spread, windowMs - 1);
          const startOf = (i: number) => Math.floor((i * last) / keys);

          for (let i = 0; i < keys; i += 1) {
            rateLimit(`spray-${i}`, options, startOf(i));
          }
          const now = last + at;
          rateLimit("after-spray", options, now);

          let live = 0;
          for (let i = 0; i < keys; i += 1) {
            if (now < startOf(i) + windowMs) live += 1;
          }
          expect(trackedKeyCount()).toBe(live + 1);
        },
      ),
      { numRuns: 100 },
    );
  });
});

import { describe, expect, it } from "vitest";
import { rateLimit } from "./rate-limit";

const opts = { limit: 3, windowMs: 60_000 };

describe("rateLimit", () => {
  it("allows the first hit for an unseen key", () => {
    expect(rateLimit("first-hit", opts, 0)).toEqual({ allowed: true });
  });

  it("allows hits up to and including the limit, then blocks", () => {
    expect(rateLimit("ladder", opts, 0).allowed).toBe(true);
    expect(rateLimit("ladder", opts, 1).allowed).toBe(true);
    expect(rateLimit("ladder", opts, 2).allowed).toBe(true);
    expect(rateLimit("ladder", opts, 3).allowed).toBe(false);
    expect(rateLimit("ladder", opts, 4).allowed).toBe(false);
  });

  it("keeps blocking right up to the instant before the window expires", () => {
    for (let i = 0; i < opts.limit; i++) {
      rateLimit("edge-before", opts, 0);
    }
    expect(rateLimit("edge-before", opts, 59_999).allowed).toBe(false);
  });

  it("resets the window at exactly now === resetAt", () => {
    for (let i = 0; i < opts.limit + 2; i++) {
      rateLimit("edge-at", opts, 0);
    }
    expect(rateLimit("edge-at", opts, 60_000)).toEqual({ allowed: true });
  });

  it("anchors the window on the first hit, not the last", () => {
    rateLimit("anchor", opts, 1_000);
    rateLimit("anchor", opts, 50_000);
    rateLimit("anchor", opts, 55_000);
    expect(rateLimit("anchor", opts, 60_000).allowed).toBe(false);
    expect(rateLimit("anchor", opts, 61_000).allowed).toBe(true);
  });

  it("starts a fresh count after a reset", () => {
    for (let i = 0; i < opts.limit + 1; i++) {
      rateLimit("fresh", opts, 0);
    }
    expect(rateLimit("fresh", opts, 60_000).allowed).toBe(true);
    expect(rateLimit("fresh", opts, 60_001).allowed).toBe(true);
    expect(rateLimit("fresh", opts, 60_002).allowed).toBe(true);
    expect(rateLimit("fresh", opts, 60_003).allowed).toBe(false);
  });

  it("tracks each key independently", () => {
    for (let i = 0; i < opts.limit; i++) {
      rateLimit("iso-a", opts, 0);
    }
    expect(rateLimit("iso-a", opts, 0).allowed).toBe(false);
    expect(rateLimit("iso-b", opts, 0).allowed).toBe(true);
  });

  it("blocks every hit past the first when the limit is 1", () => {
    const single = { limit: 1, windowMs: 1_000 };
    expect(rateLimit("single", single, 0).allowed).toBe(true);
    expect(rateLimit("single", single, 1).allowed).toBe(false);
    expect(rateLimit("single", single, 1_000).allowed).toBe(true);
  });

  it("still allows the very first hit when the limit is 0", () => {
    expect(rateLimit("zero-limit", { limit: 0, windowMs: 1_000 }, 0)).toEqual({
      allowed: true,
    });
    expect(
      rateLimit("zero-limit", { limit: 0, windowMs: 1_000 }, 1).allowed,
    ).toBe(false);
  });

  it("defaults now to the current clock", () => {
    expect(rateLimit("default-now", opts).allowed).toBe(true);
  });
});

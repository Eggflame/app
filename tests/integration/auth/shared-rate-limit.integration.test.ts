import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { auth } from "@/lib/auth";

const LIMIT = 3;
const OPTIONS = { limit: LIMIT, windowMs: 60_000 };

async function serverInstance() {
  vi.resetModules();
  const { rateLimit } = await import("@/lib/rate-limit");
  return rateLimit;
}

let block = 0;

function uniqueAddress(): string {
  block += 1;
  return `198.51.${block}.${Math.floor(Math.random() * 250) + 1}`;
}

describe("action rate limit across server instances", () => {
  it("counts the hits of two instances against one limit", async () => {
    const first = await serverInstance();
    const second = await serverInstance();
    const key = `login:${uniqueAddress()}@example.com`;

    const results = [];
    for (let i = 0; i <= LIMIT; i += 1) {
      const instance = i % 2 === 0 ? first : second;
      results.push((await instance(key, OPTIONS)).allowed);
    }

    expect(results).toEqual([...Array(LIMIT).fill(true), false]);
  });

  it("lets exactly the limit through when two instances race for the last slots", async () => {
    const first = await serverInstance();
    const second = await serverInstance();
    const key = `login:${uniqueAddress()}@example.com`;

    const results = await Promise.all(
      Array.from({ length: LIMIT * 4 }, async (_, i) => {
        const instance = i % 2 === 0 ? first : second;
        return (await instance(key, OPTIONS)).allowed;
      }),
    );

    expect(results.filter(Boolean)).toHaveLength(LIMIT);
  });
});

describe("Better Auth rate limit across server instances", () => {
  const PATH = "/request-password-reset";

  beforeEach(async () => {
    (await auth.$context).rateLimit.enabled = true;
  });

  afterEach(async () => {
    (await auth.$context).rateLimit.enabled = false;
  });

  async function requestReset(client: string): Promise<Response> {
    return await auth.handler(
      new Request(`http://127.0.0.1:3000/api/auth${PATH}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://127.0.0.1:3000",
          "x-forwarded-for": client,
        },
        body: JSON.stringify({ email: "nobody@example.com" }),
      }),
    );
  }

  it("refuses a client whose requests another instance already counted", async () => {
    const other = await serverInstance();
    const client = uniqueAddress();
    for (let i = 0; i < LIMIT; i += 1) {
      await other(`${client}|${PATH}`, { limit: LIMIT, windowMs: 300_000 });
    }

    const refused = await requestReset(client);
    expect(refused.status).toBe(429);
    const retryAfter = Number(refused.headers.get("x-retry-after"));
    expect(Number.isInteger(retryAfter)).toBe(true);
    expect(retryAfter).toBeGreaterThanOrEqual(1);
    expect(retryAfter).toBeLessThanOrEqual(300);
    expect((await requestReset(uniqueAddress())).status).toBe(200);
  });
});

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { auth } from "@/lib/auth";

const PATH = "/request-password-reset";
const LIMIT = 3;

let block = 0;

function uniqueAddress(): string {
  block += 1;
  return `198.51.${block}.${Math.floor(Math.random() * 250) + 1}`;
}

async function requestReset(forwardedFor: string): Promise<number> {
  const response = await auth.handler(
    new Request(`http://127.0.0.1:3000/api/auth${PATH}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://127.0.0.1:3000",
        "x-forwarded-for": forwardedFor,
      },
      body: JSON.stringify({ email: "nobody@example.com" }),
    }),
  );
  return response.status;
}

beforeEach(async () => {
  (await auth.$context).rateLimit.enabled = true;
});

afterEach(async () => {
  (await auth.$context).rateLimit.enabled = false;
});

describe("Better Auth rate limit behind Google's front end", () => {
  it("gives each client address its own bucket, whatever the client puts before it", async () => {
    const first = uniqueAddress();
    const second = uniqueAddress();

    const firstClient = [];
    for (let i = 0; i <= LIMIT; i += 1) {
      firstClient.push(await requestReset(`203.0.113.${i + 1}, ${first}`));
    }

    expect(firstClient.slice(0, LIMIT)).toEqual(Array(LIMIT).fill(200));
    expect(firstClient[LIMIT]).toBe(429);
    expect(await requestReset(`203.0.113.1, ${second}`)).toBe(200);
    expect(await requestReset(second)).toBe(200);
  });
});

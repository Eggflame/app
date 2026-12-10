import fc from "fast-check";
import { beforeEach, describe, expect, it } from "vitest";
import { loginAction } from "@/features/auth/actions/login";
import { requestPasswordResetAction } from "@/features/auth/actions/request-password-reset";
import { setActor } from "@/test/actor";
import { seedBrandUser } from "../../helpers/brand-app";
import { prisma } from "../../helpers/db";
import { seedCreator } from "../../helpers/seed";
import { setForwardedFor } from "../session";

const TOO_MANY = "Too many requests. Please try again in a moment.";
const WRONG_PASSWORD = "Wr0ng!Pass";

async function resetLinks(userId: string): Promise<number> {
  return await prisma.verification.count({
    where: { identifier: { startsWith: "reset-password:" }, value: userId },
  });
}

const ACTIONS = [
  {
    name: "login",
    limit: 5,
    attempt: (to: string) =>
      loginAction({ email: to, password: WRONG_PASSWORD }),
    allowed: { serverError: "Invalid email or password" },
    linksPerAttempt: 0,
  },
  {
    name: "password reset",
    limit: 3,
    attempt: (to: string) => requestPasswordResetAction({ email: to }),
    allowed: { data: undefined },
    linksPerAttempt: 1,
  },
];

let block = 0;

function uniqueAddress(): string {
  block += 1;
  return `198.51.${block}.${Math.floor(Math.random() * 250) + 1}`;
}

const casing = fc.array(fc.boolean(), { minLength: 8, maxLength: 8 });

beforeEach(() => {
  setActor({ signedIn: false });
});

describe.each(ACTIONS)(
  "$name rate limit",
  ({ limit, attempt, allowed, linksPerAttempt }) => {
    it("refuses every attempt past the limit for one email in any letter case, sends no more reset links, and leaves another email alone", async () => {
      await fc.assert(
        fc.asyncProperty(casing, async (upper) => {
          setForwardedFor(uniqueAddress());
          const { organizationId } = await seedCreator();
          const limited = await seedBrandUser(organizationId);
          const other = await seedBrandUser(organizationId);

          const results = [];
          for (let i = 0; i <= limit; i += 1) {
            const email = upper[i]
              ? limited.email.toUpperCase()
              : limited.email;
            results.push(await attempt(email));
          }

          expect(results.slice(0, limit)).toEqual(Array(limit).fill(allowed));
          expect(results[limit]).toEqual({ serverError: TOO_MANY });
          expect(await resetLinks(limited.userId)).toBe(
            limit * linksPerAttempt,
          );
          expect(await attempt(other.email)).toEqual(allowed);
          expect(await resetLinks(other.userId)).toBe(linksPerAttempt);
        }),
        { numRuns: 5 },
      );
    });
  },
);

describe("password reset rate limit per client", () => {
  const CLIENT_LIMIT = 5;

  it("refuses one client past the limit across many emails, sends no more reset links, and leaves another client alone", async () => {
    const { organizationId } = await seedCreator();
    const users = [];
    for (let i = 0; i <= CLIENT_LIMIT + 1; i += 1) {
      users.push(await seedBrandUser(organizationId));
    }
    const [other, ...targets] = users;
    const client = uniqueAddress();

    const results = [];
    for (const user of targets) {
      setForwardedFor(`203.0.113.${results.length + 1}, ${client}`);
      results.push(await requestPasswordResetAction({ email: user.email }));
    }

    expect(results.slice(0, CLIENT_LIMIT)).toEqual(
      Array(CLIENT_LIMIT).fill({ data: undefined }),
    );
    expect(results[CLIENT_LIMIT]).toEqual({ serverError: TOO_MANY });
    expect(await resetLinks(targets[CLIENT_LIMIT].userId)).toBe(0);

    setForwardedFor(uniqueAddress());
    expect(await requestPasswordResetAction({ email: other.email })).toEqual({
      data: undefined,
    });
    expect(await resetLinks(other.userId)).toBe(1);
  });
});

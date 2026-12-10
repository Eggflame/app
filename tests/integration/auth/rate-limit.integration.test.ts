import fc from "fast-check";
import { beforeEach, describe, expect, it } from "vitest";
import { loginAction } from "@/features/auth/actions/login";
import { requestPasswordResetAction } from "@/features/auth/actions/request-password-reset";
import { setActor } from "@/test/actor";

const TOO_MANY = "Too many requests. Please try again in a moment.";
const PASSWORD = "Str0ng!Pass";

let runs = 0;

const local = fc.stringMatching(/^[a-z][a-z0-9]{0,10}$/);

const casing = fc.array(fc.boolean(), { minLength: 8, maxLength: 8 });

function recase(value: string, upper: boolean) {
  return upper ? value.toUpperCase() : value;
}

const ACTIONS = [
  {
    name: "login",
    limit: 5,
    attempt: (to: string) => loginAction({ email: to, password: PASSWORD }),
  },
  {
    name: "password reset",
    limit: 3,
    attempt: (to: string) => requestPasswordResetAction({ email: to }),
  },
];

beforeEach(() => {
  setActor({ signedIn: false });
});

describe.each(ACTIONS)("$name rate limit", ({ limit, attempt }) => {
  it("refuses every attempt past the limit for one email in any letter case, and leaves another email alone", async () => {
    await fc.assert(
      fc.asyncProperty(local, local, casing, async (name, otherName, upper) => {
        runs += 1;
        const limited = `${name}.${runs}@example.test`;
        const other = `${otherName}.${runs}@sample.test`;
        const results = [];
        for (let i = 0; i <= limit; i += 1) {
          results.push(await attempt(recase(limited, upper[i])));
        }

        for (const result of results.slice(0, limit)) {
          expect(result?.serverError).not.toBe(TOO_MANY);
        }
        expect(results[limit]).toEqual({ serverError: TOO_MANY });
        expect((await attempt(other))?.serverError).not.toBe(TOO_MANY);
      }),
      { numRuns: 5 },
    );
  });
});

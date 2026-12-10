import fc from "fast-check";
import pino from "pino";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  describeStripeFailure,
  describeStripeFailureOrRef,
  failStep,
} from "@/lib/action-errors";
import { logger, pinoOptions } from "@/lib/logger";
import { ActionError } from "@/lib/safe-action";
import { resolveUniqueSlug } from "@/lib/slug";

beforeEach(() => {
  vi.spyOn(logger, "error").mockImplementation(() => {});
});

const RUNS = { numRuns: 100 };

const email = fc
  .tuple(
    fc.stringMatching(/^[a-z][a-z0-9._-]{0,14}$/),
    fc.stringMatching(/^[a-z][a-z0-9-]{0,10}$/),
    fc.constantFrom("com", "nl", "co.uk", "io"),
  )
  .map(([local, host, tld]) => `${local}@${host}.${tld}`);
const iban = fc.stringMatching(/^[A-Z]{2}[0-9]{2}[A-Z0-9]{12,20}$/);
const taxId = fc.stringMatching(/^[A-Z]{2}[0-9]{9,11}[A-Z0-9]{0,3}$/);
const personalData = fc.oneof(email, iban, taxId);
const requestId = fc.stringMatching(/^req_[A-Za-z0-9]{10,24}$/);
const filler = fc.stringMatching(/^[a-z ]{0,30}$/);

function logJson(
  fields: Record<string, unknown>,
  level: "info" | "warn" | "error" = "info",
): Record<string, unknown> {
  const lines: string[] = [];
  const logger = pino(
    { ...pinoOptions, transport: undefined },
    {
      write: (line: string) => {
        lines.push(line);
      },
    },
  );
  logger[level](fields, "event");
  return JSON.parse(lines.join(""));
}

function field(value: unknown, key: string): unknown {
  return typeof value === "object" && value !== null
    ? Reflect.get(value, key)
    : undefined;
}

describe("logger email redaction", () => {
  it("masks an email under the top-level email key, user.email and <key>.email", () => {
    fc.assert(
      fc.property(
        email,
        fc.stringMatching(/^[a-z][a-zA-Z0-9]{0,10}$/),
        (value, key) => {
          const logged = logJson({
            email: value,
            user: { email: value },
            [key]: { email: value },
          });

          for (const masked of [
            logged.email,
            field(logged.user, "email"),
            field(logged[key], "email"),
          ]) {
            expect(masked).not.toBe(value);
            expect(String(masked)).toContain("****");
            expect(String(masked).split("@")[1]).toBe(value.split("@")[1]);
          }
        },
      ),
      RUNS,
    );
  });

  it("masks the email property of a logged Error", () => {
    fc.assert(
      fc.property(email, filler, (value, message) => {
        const error = Object.assign(new Error(message), { email: value });
        const logged = logJson({ error });

        expect(field(logged.error, "email")).not.toBe(value);
        expect(String(field(logged.error, "email"))).toContain("****");
      }),
      RUNS,
    );
  });

  it("leaves values that are not emails untouched in an email field", () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 30 }).filter((value) => !value.includes("@")),
        (value) => {
          expect(logJson({ email: value }).email).toBe(value);
        },
      ),
      RUNS,
    );
  });
});

describe("logged errors", () => {
  const errorClass = fc.constantFrom(Error, TypeError, RangeError, SyntaxError);

  it("keeps the type, message and stack of an error under err or error, and sends the stack to Error Reporting only at error level", () => {
    fc.assert(
      fc.property(
        errorClass,
        fc.string({ maxLength: 40 }),
        fc.constantFrom("err", "error"),
        fc.constantFrom("info", "warn", "error") as fc.Arbitrary<
          "info" | "warn" | "error"
        >,
        (ErrorClass, message, key, level) => {
          const error = new ErrorClass(message);
          const logged = logJson({ [key]: error }, level);

          expect(logged[key]).toMatchObject({
            type: ErrorClass.name,
            message,
            stack: error.stack,
          });
          expect(logged.stack_trace).toBe(
            level === "error" ? error.stack : undefined,
          );
        },
      ),
      RUNS,
    );
  });
});

describe("thrown errors", () => {
  it("never carry the name a unique slug was asked for, nor its slug", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(
          personalData,
          fc.tuple(filler, email).map(([a, b]) => a + b),
        ),
        async (base) => {
          const slug = await resolveUniqueSlug(base, async () => false);
          const error = await resolveUniqueSlug(base, async () => true).catch(
            (caught: unknown) => caught,
          );

          expect(error).toBeInstanceOf(Error);
          const message = String(field(error, "message"));
          expect(message).not.toContain(base);
          expect(message).not.toContain(slug);
        },
      ),
      RUNS,
    );
  });
});

describe("admin-facing action error messages", () => {
  const stripeError = fc.record({
    type: fc.constantFrom(
      "StripeInvalidRequestError",
      "StripeCardError",
      "StripePermissionError",
      "StripeAPIError",
      "StripeConnectionError",
    ),
    code: fc.option(
      fc.constantFrom(
        "country_unsupported",
        "email_invalid",
        "parameter_missing",
        "tax_id_invalid",
        "tax_id_already_exists",
        "address_invalid",
        "balance_insufficient",
        "anything_else",
      ),
      { nil: undefined },
    ),
    requestId: fc.option(requestId, { nil: undefined }),
    statusCode: fc.constantFrom(400, 402, 403, 404, 429, 500),
    leaked: personalData,
    before: filler,
    after: filler,
  });

  it("never carries the SDK message of a Stripe error", () => {
    fc.assert(
      fc.property(
        stripeError,
        fc.string({ minLength: 1, maxLength: 20 }),
        (input, step) => {
          const error = {
            type: input.type,
            code: input.code,
            requestId: input.requestId,
            statusCode: input.statusCode,
            message: `${input.before} ${input.leaked} ${input.after}`,
          };
          const { message, ref } = describeStripeFailureOrRef(error, step);

          expect(message).not.toContain(input.leaked);
          expect(message.startsWith(step)).toBe(true);
          if (describeStripeFailure(error) === null) {
            expect(message).toContain(ref);
          }
          expect(ref).toBe(input.requestId ?? ref);
        },
      ),
      RUNS,
    );
  });

  it("never carries the message of a plain error through failStep", () => {
    fc.assert(
      fc.property(personalData, filler, (leaked, text) => {
        const thrown = (() => {
          try {
            failStep("Step", new Error(`${text} ${leaked}`), {
              creatorId: "c1",
            });
          } catch (error) {
            return error;
          }
          return null;
        })();

        expect(thrown).toBeInstanceOf(ActionError);
        expect(String(field(thrown, "message"))).not.toContain(leaked);
      }),
      RUNS,
    );
  });

  it("only answers with fixed copy for a mapped Stripe code", () => {
    fc.assert(
      fc.property(stripeError, (input) => {
        const copy = describeStripeFailure({
          type: input.type,
          code: input.code,
          message: input.leaked,
        });

        if (copy !== null) {
          expect(copy).not.toContain(input.leaked);
          expect(copy).toMatch(/^[A-Z][A-Za-z ,.'-]+\.$/);
        }
      }),
      RUNS,
    );
  });
});

describe("logged third-party errors", () => {
  it('never carry an email in the logged message of an error, as for an SDK error "http error 400: recipient a@a.com is blocked"', () => {
    fc.assert(
      fc.property(
        email,
        filler,
        fc.constantFrom("err", "error"),
        fc.constantFrom("message", "cause", "field"),
        (value, text, key, where) => {
          const leaked = `${text} ${value}`;
          const err =
            where === "message"
              ? new Error(leaked)
              : where === "cause"
                ? new Error("send failed", { cause: new Error(leaked) })
                : Object.assign(new Error("send failed"), {
                    response: { body: { detail: leaked } },
                  });
          const line = JSON.stringify(logJson({ [key]: err }, "error"));

          expect(line).not.toContain(value);
        },
      ),
      {
        ...RUNS,
        examples: [["a@a.com", "http error 400: recipient", "err", "message"]],
      },
    );
  });
});

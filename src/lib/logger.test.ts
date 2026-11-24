import { Writable } from "node:stream";
import pino from "pino";
import { describe, expect, it } from "vitest";
import { pinoOptions } from "./logger";

function getCensor() {
  const { redact } = pinoOptions;
  if (!redact || Array.isArray(redact) || typeof redact.censor !== "function") {
    throw new Error("pinoOptions.redact.censor is not a function");
  }
  return redact.censor;
}

function mask(value: unknown) {
  return getCensor()(value, ["email"]);
}

describe("pinoOptions.redact", () => {
  it("targets the email paths", () => {
    const { redact } = pinoOptions;
    if (!redact || Array.isArray(redact)) throw new Error("expected an object");

    expect(redact.paths).toEqual(["email", "user.email", "*.email"]);
  });
});

describe("email censor", () => {
  it("keeps the first and last characters of a long local part", () => {
    expect(mask("first.last@example.com")).toBe("f****t@example.com");
  });

  it("masks a three-character local part, exposing two of its three characters", () => {
    expect(mask("abc@example.com")).toBe("a****c@example.com");
  });

  it("leaves a two-character local part fully visible", () => {
    expect(mask("ab@example.com")).toBe("ab****@example.com");
  });

  it("leaves a one-character local part fully visible", () => {
    expect(mask("a@example.com")).toBe("a****@example.com");
  });

  it("preserves the full domain, including subdomains", () => {
    expect(mask("someone@mail.corp.example.co.uk")).toBe(
      "s****e@mail.corp.example.co.uk",
    );
  });

  it("passes non-email strings through untouched", () => {
    expect(mask("not-an-email")).toBe("not-an-email");
    expect(mask("")).toBe("");
    expect(mask("no-domain@localhost")).toBe("no-domain@localhost");
    expect(mask("two@at@example.com")).toBe("two@at@example.com");
    expect(mask("has space@example.com")).toBe("has space@example.com");
  });

  it("passes non-string values through untouched", () => {
    const obj = { email: "first.last@example.com" };

    expect(mask(42)).toBe(42);
    expect(mask(null)).toBe(null);
    expect(mask(undefined)).toBe(undefined);
    expect(mask(true)).toBe(true);
    expect(mask(obj)).toBe(obj);
    expect(mask(["a@b.com"])).toEqual(["a@b.com"]);
  });

  it("is idempotent - masking an already-masked value leaves it unchanged", () => {
    const once = mask("first.last@example.com");

    expect(mask(once)).toBe(once);
  });
});

function capture() {
  const lines: Record<string, unknown>[] = [];
  const stream = new Writable({
    write(chunk, _encoding, done) {
      lines.push(JSON.parse(chunk.toString()));
      done();
    },
  });
  return {
    logger: pino({ ...pinoOptions, transport: undefined }, stream),
    lines,
  };
}

describe("Error Reporting fields", () => {
  it("adds the stack as stack_trace to error entries for Error Reporting", () => {
    const { logger, lines } = capture();
    const err = new Error("boom");

    logger.error({ err }, "boom");

    expect(lines[0]).toMatchObject({
      severity: "ERROR",
      message: "boom",
      stack_trace: err.stack,
    });
  });

  it("leaves warnings out of Error Reporting", () => {
    const { logger, lines } = capture();

    logger.warn({ err: new Error("expected") }, "expected");

    expect(lines[0]).not.toHaveProperty("stack_trace");
  });
});

describe("error serialization", () => {
  it("keeps the type, message and stack of an error logged under error", () => {
    const { logger, lines } = capture();
    const error = new TypeError("transfer failed");

    logger.error({ error, invoiceId: "inv_1" }, "issuing failed");

    expect(lines[0]).toMatchObject({
      invoiceId: "inv_1",
      error: {
        type: "TypeError",
        message: "transfer failed",
        stack: error.stack,
      },
      stack_trace: error.stack,
    });
  });

  it("keeps the message of an error logged under err", () => {
    const { logger, lines } = capture();

    logger.warn({ err: new Error("boom") }, "warned");

    expect(lines[0]).toMatchObject({ err: { message: "boom" } });
  });

  it("passes a non-error value under error through", () => {
    const { logger, lines } = capture();

    logger.warn({ error: "plain text" }, "warned");

    expect(lines[0]).toMatchObject({ error: "plain text" });
  });
});

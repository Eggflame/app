import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  appEnvWith,
  keysEnv,
  SANDBOX_DATABASE_URL,
  SANDBOX_FAKE_SERVICES_URL,
  sandboxAppEnv,
} from "./env";

let dir: string;
const file = () => path.join(dir, ".env.local");

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "sandbox-keys-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("the sandbox with keys", () => {
  it("talks to real Stripe with the test key from .env.local", () => {
    writeFileSync(file(), "STRIPE_API_KEY=sk_test_local\n");

    const env = appEnvWith(keysEnv(file()));

    expect(env.STRIPE_API_KEY).toBe("sk_test_local");
    expect(env).not.toHaveProperty("STRIPE_API_BASE_URL");
  });

  it("keeps the sandbox database and address whatever .env.local says", () => {
    writeFileSync(
      file(),
      [
        "DATABASE_URL=mongodb://elsewhere/app",
        "PORT=3000",
        "BETTER_AUTH_URL=http://localhost:3000",
        "NEXT_PUBLIC_APP_URL=http://localhost:3000",
      ].join("\n"),
    );

    const env = appEnvWith(keysEnv(file()));

    expect(env.DATABASE_URL).toBe(SANDBOX_DATABASE_URL);
    expect(env.PORT).toBe(sandboxAppEnv.PORT);
    expect(env.BETTER_AUTH_URL).toBe(sandboxAppEnv.BETTER_AUTH_URL);
    expect(env.NEXT_PUBLIC_APP_URL).toBe(sandboxAppEnv.NEXT_PUBLIC_APP_URL);
  });

  it("keeps fake Stripe when .env.local has no Stripe key", () => {
    writeFileSync(file(), "SCW_SECRET_KEY=local\n");

    const env = appEnvWith(keysEnv(file()));

    expect(env.SCW_SECRET_KEY).toBe("local");
    expect(env.STRIPE_API_BASE_URL).toBe(SANDBOX_FAKE_SERVICES_URL);
  });

  it("refuses a live Stripe key", () => {
    writeFileSync(file(), "STRIPE_API_KEY=sk_live_local\n");

    expect(() => keysEnv(file())).toThrow("not a live key");
  });

  it("says which file it needs when .env.local is missing", () => {
    expect(() => keysEnv(file())).toThrow(file());
  });
});

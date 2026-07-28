import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: vi.fn(),
}));

import { cookies } from "next/headers";
import { getLocale, getTimeZone } from "./locale";

function setCookies(store: Record<string, string>) {
  vi.mocked(cookies).mockResolvedValue({
    get: (name: string) =>
      name in store ? { name, value: store[name] } : undefined,
  } as never);
}

beforeEach(() => {
  vi.clearAllMocks();
  setCookies({});
});

describe("getLocale", () => {
  it("returns the locale cookie value", async () => {
    setCookies({ locale: "nl-NL" });
    expect(await getLocale()).toBe("nl-NL");
  });

  it("falls back to en-US when the cookie is absent", async () => {
    expect(await getLocale()).toBe("en-US");
  });

  it("falls back to en-US when the cookie is an empty string (|| not ??)", async () => {
    setCookies({ locale: "" });
    expect(await getLocale()).toBe("en-US");
  });

  it("does not validate the locale value", async () => {
    setCookies({ locale: "not-a-locale" });
    expect(await getLocale()).toBe("not-a-locale");
  });

  it("reads the 'locale' cookie, not any other name", async () => {
    setCookies({ tz: "Europe/Amsterdam", other: "x" });
    expect(await getLocale()).toBe("en-US");
  });
});

describe("getTimeZone", () => {
  it("returns a valid IANA zone from the tz cookie", async () => {
    setCookies({ tz: "Europe/Amsterdam" });
    expect(await getTimeZone()).toBe("Europe/Amsterdam");
  });

  it("accepts the literal UTC zone", async () => {
    setCookies({ tz: "UTC" });
    expect(await getTimeZone()).toBe("UTC");
  });

  it("falls back to UTC when the cookie is absent", async () => {
    expect(await getTimeZone()).toBe("UTC");
  });

  it("falls back to UTC for a garbage zone that would throw inside Intl", async () => {
    setCookies({ tz: "Not/AZone" });
    expect(await getTimeZone()).toBe("UTC");
  });

  it("falls back to UTC for an empty string", async () => {
    setCookies({ tz: "" });
    expect(await getTimeZone()).toBe("UTC");
  });

  it("accepts offset-style zones that Intl supports", async () => {
    setCookies({ tz: "America/New_York" });
    expect(await getTimeZone()).toBe("America/New_York");
  });
});

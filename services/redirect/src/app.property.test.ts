import fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.ts";
import type { LinkLookup, LookupResult } from "./links.ts";

const SCRIPT_MARKERS = /<script|javascript:|on(?:load|error|click)\s*=/i;

const slugText = fc.oneof(
  fc.string({ unit: "grapheme", maxLength: 40 }),
  fc.constantFrom(
    "<script>alert(1)</script>",
    "javascript:alert(1)",
    "onload=alert(1)",
    "..",
    "%00",
    "health",
    "robots.txt",
    "favicon.ico",
  ),
);

const path = fc.oneof(
  slugText.map((slug) => `/${encodeURIComponent(slug)}`),
  fc.webSegment().map((segment) => `/${segment}`),
  fc.webPath().map((webPath) => `/${webPath}`),
  fc.constantFrom("/", "/a/b", "/%3Cscript%3E", "/%E0%A4%A"),
);

const method = fc.constantFrom(
  "GET",
  "HEAD",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "OPTIONS",
);

const requestHeaders = fc.record({
  userAgent: fc.oneof(
    fc
      .string({ maxLength: 60 })
      .map((value) => value.replace(/[^\x20-\x7e]/g, "")),
    fc.constantFrom("curl/8.5.0", "Googlebot", "Mozilla/5.0 Chrome/126.0"),
  ),
  secFetch: fc.boolean(),
  cookie: fc.option(fc.constantFrom("session=abc", "a=b; c=d"), {
    nil: undefined,
  }),
});

const destination = fc.webUrl({ validSchemes: ["https"] });

type Behavior =
  | { kind: "hit"; destinationUrl: string }
  | { kind: "miss" }
  | { kind: "throw" }
  | { kind: "reject" };

const behavior: fc.Arbitrary<Behavior> = fc.oneof(
  destination.map((destinationUrl) => ({
    kind: "hit" as const,
    destinationUrl,
  })),
  fc.constant({ kind: "miss" as const }),
  fc.constant({ kind: "throw" as const }),
  fc.constant({ kind: "reject" as const }),
);

function lookupFor(selected: Behavior): LinkLookup {
  return async (): Promise<LookupResult> => {
    if (selected.kind === "throw") throw new Error("<script>alert(1)</script>");
    if (selected.kind === "reject") {
      return Promise.reject(new Error("javascript:alert(1)"));
    }
    return selected.kind === "hit"
      ? { outcome: "hit", destinationUrl: selected.destinationUrl }
      : { outcome: "miss" };
  };
}

describe("redirect responses", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("never set a cookie, never cache and never carry a script, whatever the request", async () => {
    await fc.assert(
      fc.asyncProperty(
        path,
        method,
        requestHeaders,
        behavior,
        async (requestPath, requestMethod, headers, selected) => {
          const app = createApp(lookupFor(selected));
          const response = await app.request(requestPath, {
            method: requestMethod,
            headers: {
              ...(headers.userAgent ? { "user-agent": headers.userAgent } : {}),
              ...(headers.secFetch ? { "sec-fetch-mode": "navigate" } : {}),
              ...(headers.cookie ? { cookie: headers.cookie } : {}),
            },
          });

          expect(response.headers.get("set-cookie")).toBeNull();
          expect(response.headers.get("cache-control")).toBe("no-store");
          expect(response.headers.get("content-type") ?? "").not.toContain(
            "text/html",
          );
          expect(await response.text()).not.toMatch(SCRIPT_MARKERS);
        },
      ),
      { numRuns: 200 },
    );
  });

  it("redirect to exactly the destination the lookup returned", async () => {
    await fc.assert(
      fc.asyncProperty(slugText, destination, async (slug, destinationUrl) => {
        const app = createApp(async () => ({ outcome: "hit", destinationUrl }));
        const response = await app.request(`/${encodeURIComponent(slug)}`);

        if (response.status === 302) {
          expect(response.headers.get("location")).toBe(destinationUrl);
        } else {
          expect(response.headers.get("location")).toBeNull();
        }
      }),
      { numRuns: 100 },
    );
  });
});

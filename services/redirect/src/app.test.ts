import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, RESERVED_PATHS } from "./app.ts";
import type { LinkLookup } from "./links.ts";

const SLUG = "bcdfghjk";
const EXPIRED_SLUG = "expiredx";
const DESTINATION = "https://brand.test/launch";

const BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const BROWSER_HEADERS = {
  "user-agent": BROWSER_UA,
  "sec-fetch-site": "cross-site",
  "sec-fetch-mode": "navigate",
  "sec-fetch-dest": "document",
};

const SCRIPT_MARKERS = /<script|javascript:|on(?:load|error|click)\s*=/i;

const destinations = new Map<string, string>();
const expired = new Set<string>();

const lookup = vi.fn<LinkLookup>(async (slug) => {
  const destinationUrl = destinations.get(slug);
  if (destinationUrl !== undefined) return { outcome: "hit", destinationUrl };
  return expired.has(slug) ? { outcome: "expired" } : { outcome: "miss" };
});

const app = createApp(lookup);

async function expectInert(
  response: Response,
  { html = false } = {},
): Promise<void> {
  expect(response.headers.get("set-cookie")).toBeNull();
  expect(response.headers.get("cache-control")).toBe("no-store");
  if (!html) {
    expect(response.headers.get("content-type") ?? "").not.toContain(
      "text/html",
    );
  }
  await expect(response.text()).resolves.not.toMatch(SCRIPT_MARKERS);
}

beforeEach(() => {
  destinations.clear();
  destinations.set(SLUG, DESTINATION);
  expired.clear();
  expired.add(EXPIRED_SLUG);
  lookup.mockClear();
});

describe("redirect app", () => {
  it("redirects a known slug to its destination", async () => {
    const response = await app.request(`/${SLUG}`, {
      headers: BROWSER_HEADERS,
    });

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(DESTINATION);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(lookup).toHaveBeenCalledExactlyOnceWith(SLUG, false);
  });

  it("returns 404 for an unknown slug", async () => {
    const response = await app.request("/nosuchsl", {
      headers: BROWSER_HEADERS,
    });

    expect(response.status).toBe(404);
    expect(response.headers.get("location")).toBeNull();
    expect(lookup).toHaveBeenCalledExactlyOnceWith("nosuchsl", false);
  });

  it("serves the branded 410 page for an expired slug", async () => {
    const response = await app.request(`/${EXPIRED_SLUG}`, {
      headers: BROWSER_HEADERS,
    });

    expect(response.status).toBe(410);
    expect(response.headers.get("location")).toBeNull();
    expect(response.headers.get("content-type")).toContain("text/html");

    const body = await response.text();
    expect(body).toContain("This promotion has ended");
    expect(body).toContain("Eggflame");
  });

  it("sets no cookie and serves no script or external asset on the 410 page", async () => {
    const response = await app.request(`/${EXPIRED_SLUG}`, {
      headers: BROWSER_HEADERS,
    });
    const body = await response.text();

    expect(response.headers.get("set-cookie")).toBeNull();
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body).not.toMatch(SCRIPT_MARKERS);
    expect(body).not.toMatch(/<link|<img|src=|url\(|@import|https?:\/\//i);
  });

  it("still redirects a flagged fetch, marked as flagged", async () => {
    const response = await app.request(`/${SLUG}`, {
      headers: { "user-agent": "curl/8.5.0" },
    });

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(DESTINATION);
    expect(lookup).toHaveBeenCalledExactlyOnceWith(SLUG, true);
  });

  it("still redirects a HEAD request, marked as flagged", async () => {
    const response = await app.request(`/${SLUG}`, {
      method: "HEAD",
      headers: BROWSER_HEADERS,
    });

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(DESTINATION);
    expect(await response.text()).toBe("");
    expect(lookup).toHaveBeenCalledExactlyOnceWith(SLUG, true);
  });

  it("logs the classification but never the user agent or client IP", async () => {
    const lines: string[] = [];
    const spies = (["log", "error", "warn", "info"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        lines.push(args.join(" "));
      }),
    );

    const trackedHeaders = {
      "x-forwarded-for": "203.0.113.7, 198.51.100.2",
    };

    await app.request(`/${SLUG}`, {
      headers: { ...BROWSER_HEADERS, ...trackedHeaders },
    });
    await app.request(`/${SLUG}`, {
      headers: { "user-agent": "curl/8.5.0", ...trackedHeaders },
    });
    await app.request(`/${EXPIRED_SLUG}`, {
      headers: { ...BROWSER_HEADERS, ...trackedHeaders },
    });
    lookup.mockRejectedValueOnce(new Error("database unreachable"));
    await app.request(`/${SLUG}`, {
      headers: { ...BROWSER_HEADERS, ...trackedHeaders },
    });

    const output = lines.join("\n");
    expect(output).toContain(`${SLUG} hit (human)`);
    expect(output).toContain(`${SLUG} hit (ua)`);
    expect(output).toContain(`${EXPIRED_SLUG} expired (human)`);
    expect(output).toContain(`/${SLUG} failed: database unreachable`);
    expect(output).not.toContain("203.0.113.7");
    expect(output).not.toContain("198.51.100.2");
    expect(output).not.toContain(BROWSER_UA);
    expect(output).not.toContain("curl/8.5.0");

    const lookupPayload = JSON.stringify(lookup.mock.calls);
    expect(lookupPayload).not.toContain("203.0.113.7");
    expect(lookupPayload).not.toContain(BROWSER_UA);

    for (const spy of spies) {
      spy.mockRestore();
    }
  });

  it("returns 404 for the root path without a lookup", async () => {
    const response = await app.request("/");

    expect(response.status).toBe(404);
    expect(lookup).not.toHaveBeenCalled();
  });

  it("answers /health with 200", async () => {
    const response = await app.request("/health");

    expect(response.status).toBe(200);
  });

  it("handles favicon.ico and robots.txt without a redirect", async () => {
    const favicon = await app.request("/favicon.ico");
    expect(favicon.status).toBe(204);
    expect(favicon.headers.get("location")).toBeNull();

    const robots = await app.request("/robots.txt");
    expect(robots.status).toBe(200);
    expect(await robots.text()).toContain("Disallow: /");
  });

  it("never looks up a reserved path as a slug", async () => {
    for (const path of RESERVED_PATHS) {
      destinations.set(path, "https://brand.test/reserved");
      const response = await app.request(`/${path}`);

      expect(response.status).not.toBe(302);
      expect(response.headers.get("location")).toBeNull();
    }

    expect(lookup).not.toHaveBeenCalled();
  });

  it("serves no cookie and no script on any response path", async () => {
    const paths = [
      "/",
      `/${SLUG}`,
      "/nosuchsl",
      ...[...RESERVED_PATHS].map((reserved) => `/${reserved}`),
    ];

    for (const path of paths) {
      await expectInert(await app.request(path));
    }

    await expectInert(await app.request(`/${EXPIRED_SLUG}`), { html: true });

    lookup.mockImplementationOnce(() => {
      throw new Error("database unreachable");
    });
    await expectInert(await app.request(`/${SLUG}`));
  });

  it("answers 503 when the lookup fails, without a retry", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});

    lookup.mockRejectedValueOnce(new Error("database unreachable"));
    const response = await app.request(`/${SLUG}`);

    expect(response.status).toBe(503);
    expect(response.headers.get("location")).toBeNull();
    expect(lookup).toHaveBeenCalledTimes(1);

    log.mockRestore();
  });

  it("reads the destination on every request", async () => {
    const first = await app.request(`/${SLUG}`);
    expect(first.headers.get("location")).toBe(DESTINATION);

    destinations.set(SLUG, "https://brand.test/relaunch");

    const second = await app.request(`/${SLUG}`);
    expect(second.headers.get("location")).toBe("https://brand.test/relaunch");
    expect(lookup).toHaveBeenCalledTimes(2);
  });
});

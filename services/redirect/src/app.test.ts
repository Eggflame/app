import { beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, RESERVED_PATHS } from "./app.ts";
import type { LinkLookup } from "./links.ts";

const SLUG = "bcdfghjk";
const DESTINATION = "https://brand.test/launch";

const SCRIPT_MARKERS = /<script|<html|javascript:|on(?:load|error|click)\s*=/i;

const destinations = new Map<string, string>();

const lookup = vi.fn<LinkLookup>(
  async (slug) => destinations.get(slug) ?? null,
);

const app = createApp(lookup);

async function expectInert(response: Response): Promise<void> {
  expect(response.headers.get("set-cookie")).toBeNull();
  expect(response.headers.get("content-type") ?? "").not.toContain("text/html");
  expect(response.headers.get("cache-control")).toBe("no-store");
  await expect(response.text()).resolves.not.toMatch(SCRIPT_MARKERS);
}

beforeEach(() => {
  destinations.clear();
  destinations.set(SLUG, DESTINATION);
  lookup.mockClear();
});

describe("redirect app", () => {
  it("redirects a known slug to its destination", async () => {
    const response = await app.request(`/${SLUG}`);

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe(DESTINATION);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(lookup).toHaveBeenCalledExactlyOnceWith(SLUG);
  });

  it("returns 404 for an unknown slug", async () => {
    const response = await app.request("/nosuchsl");

    expect(response.status).toBe(404);
    expect(response.headers.get("location")).toBeNull();
    expect(lookup).toHaveBeenCalledExactlyOnceWith("nosuchsl");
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

    lookup.mockImplementationOnce(() => {
      throw new Error("database unreachable");
    });
    await expectInert(await app.request(`/${SLUG}`));
  });

  it("answers 503 when the lookup fails, without logging the request", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const log = vi.spyOn(console, "log").mockImplementation(() => {});

    lookup.mockRejectedValueOnce(new Error("database unreachable"));
    const response = await app.request(`/${SLUG}`);

    expect(response.status).toBe(503);
    expect(response.headers.get("location")).toBeNull();
    expect(error).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();

    error.mockRestore();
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

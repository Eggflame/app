import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * The redirect service (services/redirect) bypasses Prisma and uses two
 * collections with the MongoDB driver: it finds a TrackedLink by slug, returns
 * destinationUrl and atomically increments the two counters, then inserts one
 * TrackedLinkClick per counted redirect. Editing the schema in a way that
 * breaks that contract must fail the app suite, because nothing else ties the
 * two consumers together.
 */

const schema = readFileSync("prisma/schema.prisma", "utf8");
const model = schema.match(/model TrackedLink \{[^}]*\}/)?.[0];
const clickModel = schema.match(/model TrackedLinkClick \{[^}]*\}/)?.[0];

describe("TrackedLink contract with the redirect service", () => {
  it("keeps the collection name the service reads", () => {
    expect(model).toBeDefined();
    expect(model).toContain('@@map("tracked_link")');
  });

  it("keeps slug as the unique string key the service looks up", () => {
    expect(model).toMatch(/^\s*slug\s+String\s+@unique\s*$/m);
  });

  it("keeps destinationUrl as the string the service redirects to", () => {
    expect(model).toMatch(/^\s*destinationUrl\s+String\s*$/m);
  });

  it("keeps the two counters the service increments", () => {
    expect(model).toMatch(/^\s*clickCount\s+Int\s+@default\(0\)\s*$/m);
    expect(model).toMatch(/^\s*filteredClickCount\s+Int\s+@default\(0\)\s*$/m);
  });
});

describe("TrackedLinkClick contract with the redirect service", () => {
  it("keeps the collection name the service writes", () => {
    expect(clickModel).toBeDefined();
    expect(clickModel).toContain('@@map("tracked_link_click")');
  });

  it("keeps the fields the service inserts", () => {
    expect(clickModel).toMatch(
      /^\s*trackedLinkId\s+String\s+@db\.ObjectId\s*$/m,
    );
    expect(clickModel).toMatch(/^\s*clickedAt\s+DateTime\s*$/m);
    expect(clickModel).toMatch(/^\s*flagged\s+Boolean\s*$/m);
  });

  it("keeps the index on link and time for clicks over time", () => {
    expect(clickModel).toContain("@@index([trackedLinkId, clickedAt])");
  });
});

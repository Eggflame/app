import fc from "fast-check";
import { type Db, ObjectId } from "mongodb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, RESERVED_PATHS } from "./app.ts";
import { createLinkLookup } from "./links.ts";

type Row = Record<string, unknown>;
type Change = { $inc?: Record<string, number>; $set?: Row };

const SLUG = "bcdfghjk";

function memoryDb() {
  const collections = new Map<string, Row[]>();
  const rowsOf = (name: string) => {
    const rows = collections.get(name) ?? [];
    collections.set(name, rows);
    return rows;
  };

  const write = (
    name: string,
    filter: Row,
    change: Change,
    upsert: boolean | undefined,
  ) => {
    for (const value of Object.values(filter)) {
      if (typeof value === "object" && !(value instanceof ObjectId)) {
        if (!(value instanceof Date)) throw new Error("query operator");
      }
    }
    const rows = rowsOf(name);
    let row = rows.find((candidate) =>
      Object.entries(filter).every(([key, value]) => candidate[key] === value),
    );
    if (!row && upsert) {
      row = { ...filter };
      rows.push(row);
    }
    if (!row) return null;
    Object.assign(row, change.$set);
    for (const [key, step] of Object.entries(change.$inc ?? {})) {
      row[key] = Number(row[key] ?? 0) + step;
    }
    return row;
  };

  const db = {
    collection: (name: string) => ({
      findOneAndUpdate: async (
        filter: Row,
        change: Change,
        options?: { upsert?: boolean },
      ) => write(name, filter, change, options?.upsert),
      updateOne: async (
        filter: Row,
        change: Change,
        options?: { upsert?: boolean },
      ) => write(name, filter, change, options?.upsert),
    }),
  };

  rowsOf("tracked_link").push({
    _id: new ObjectId("6650f1c2a4b3c2d1e0f9a8b7"),
    slug: SLUG,
    destinationUrl: "https://brand.test/launch",
    clickCount: 0,
    filteredClickCount: 0,
  });

  return {
    db: db as unknown as Db,
    snapshot: () =>
      JSON.stringify([...collections].filter(([, r]) => r.length)),
  };
}

const slugText = fc.oneof(
  fc.string({ unit: "grapheme", maxLength: 40 }),
  fc.stringMatching(/^[0-9b-df-hj-np-tv-z]{8}$/),
  fc.constantFrom(
    SLUG.toUpperCase(),
    `${SLUG} `,
    `${SLUG}\0`,
    SLUG.slice(1),
    '{"$ne":null}',
    "__proto__",
    "constructor",
    ".*",
    "..",
    ...RESERVED_PATHS,
  ),
);

const requestPath = fc.oneof(
  slugText.map((slug) => `/${encodeURIComponent(slug)}`),
  fc.webPath().map((path) => `/${path}`),
  fc.constantFrom(
    "/",
    "/%",
    "/%E0%A4%A",
    "/%00",
    `/${SLUG}/`,
    `/${SLUG}/extra`,
    `/x/${SLUG}`,
    "/?slug[$ne]=x",
  ),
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

const namesTheLink = (path: string) =>
  new URL(`http://localhost${path}`).pathname === `/${SLUG}`;

describe("redirect slugs under fuzzed requests", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("set no cookie on a hit or a miss", async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.oneof(fc.constant(`/${SLUG}`), requestPath),
        method,
        fc.boolean(),
        async (path, requestMethod, browser) => {
          const { db } = memoryDb();
          const response = await createApp(createLinkLookup(db)).request(path, {
            method: requestMethod,
            headers: {
              cookie: "session=abc",
              ...(browser ? { "sec-fetch-mode": "navigate" } : {}),
            },
          });

          expect(response.headers.get("set-cookie")).toBeNull();
        },
      ),
      { numRuns: 200 },
    );
  });

  it("answer a miss with a defined response and write nothing", async () => {
    await fc.assert(
      fc.asyncProperty(
        requestPath.filter((path) => !namesTheLink(path)),
        method,
        fc.boolean(),
        async (path, requestMethod, browser) => {
          const { db, snapshot } = memoryDb();
          const before = snapshot();
          const response = await createApp(createLinkLookup(db)).request(path, {
            method: requestMethod,
            headers: browser ? { "sec-fetch-mode": "navigate" } : {},
          });

          expect([200, 204, 404]).toContain(response.status);
          expect(response.headers.get("location")).toBeNull();
          expect(snapshot()).toBe(before);
        },
      ),
      { numRuns: 300 },
    );
  });

  it("count a hit, so the unchanged database above means something", async () => {
    const { db, snapshot } = memoryDb();
    const before = snapshot();

    const response = await createApp(createLinkLookup(db)).request(`/${SLUG}`);

    expect(response.status).toBe(302);
    expect(snapshot()).not.toBe(before);
  });
});

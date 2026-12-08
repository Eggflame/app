import { describe, expect, it } from "vitest";
import { slowQueryFields } from "./slow-query";

describe("slowQueryFields", () => {
  it("ignores a command under the threshold", () => {
    expect(
      slowQueryFields({ query: "db.brand.aggregate([])", duration: 499 }),
    ).toBeNull();
  });

  it("logs a command at exactly the threshold", () => {
    expect(
      slowQueryFields({ query: "db.brand.aggregate([])", duration: 500 }),
    ).toEqual({ collection: "brand", command: "aggregate", durationMs: 500 });
  });

  it("names the collection and command of a slow one, without the query text", () => {
    expect(
      slowQueryFields({
        query:
          'db.user.aggregate([ { $match: { $expr: { $and: [ { $eq: [ "$email", "someone@example.com", ], }, ], }, }, }, { $limit: 1, }, ])',
        duration: 3104.6,
      }),
    ).toEqual({ collection: "user", command: "aggregate", durationMs: 3105 });
  });

  it("logs a slow command whose text it cannot parse", () => {
    expect(slowQueryFields({ query: "ping", duration: 900 })).toEqual({
      collection: null,
      command: null,
      durationMs: 900,
    });
  });
});

import { describe, expect, it, vi } from "vitest";
import { nonReadActions } from "@/scripts/read-only";

vi.mock("@/lib/prisma");

const user = [{ user: "release", db: "admin" }];

describe("nonReadActions", () => {
  it("accepts a user with only the read role", () => {
    expect(
      nonReadActions({
        authInfo: {
          authenticatedUsers: user,
          authenticatedUserPrivileges: [
            {
              resource: { db: "prod", collection: "" },
              actions: ["find", "listCollections", "listIndexes", "dbStats"],
            },
          ],
        },
      }),
    ).toEqual([]);
  });

  it("names every action beyond reading", () => {
    expect(
      nonReadActions({
        authInfo: {
          authenticatedUsers: user,
          authenticatedUserPrivileges: [
            { resource: { db: "prod" }, actions: ["find", "insert"] },
            { resource: { db: "prod" }, actions: ["update", "insert"] },
          ],
        },
      }),
    ).toEqual(["insert", "update"]);
  });

  it("refuses a connection without a user, since it may do anything", () => {
    expect(nonReadActions({ authInfo: { authenticatedUsers: [] } })).toEqual([
      "<no authenticated user>",
    ]);
  });
});

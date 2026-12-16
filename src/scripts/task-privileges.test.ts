import { describe, expect, it, vi } from "vitest";
import { loadTasks } from "@/release-tasks";
import { excessPrivileges, neededActions } from "@/scripts/task-privileges";

vi.mock("@/lib/prisma");

const user = [{ user: "release-tasks", db: "admin" }];
const status = (
  privileges: { resource: Record<string, unknown>; actions: string[] }[],
) => ({
  authInfo: {
    authenticatedUsers: user,
    authenticatedUserPrivileges: privileges,
  },
});
const READ = {
  resource: { db: "prod", collection: "" },
  actions: ["find", "listCollections", "listIndexes", "dbStats"],
};
const ROLE = [
  READ,
  { resource: { db: "prod", collection: "payout" }, actions: ["createIndex"] },
  { resource: { db: "prod", collection: "release_task" }, actions: ["insert"] },
];
const needed = neededActions(loadTasks());

describe("excessPrivileges", () => {
  it("The task database user may create indexes on any collection of its database, and may write data only to the collections that the tasks name.", () => {
    expect(needed).toEqual({
      invoice_recipient_email: ["createIndex"],
      payout: ["createIndex"],
      release_task: ["insert"],
    });
    expect(excessPrivileges(status(ROLE), "prod", needed)).toEqual([]);
    expect(
      excessPrivileges(
        status([
          READ,
          {
            resource: { db: "prod", collection: "" },
            actions: ["createIndex"],
          },
          {
            resource: { db: "prod", collection: "release_task" },
            actions: ["insert"],
          },
        ]),
        "prod",
        needed,
      ),
    ).toEqual([]);
    expect(
      excessPrivileges(
        status([
          ...ROLE,
          {
            resource: { db: "prod", collection: "creator" },
            actions: ["update"],
          },
        ]),
        "prod",
        needed,
      ),
    ).toEqual(['update on {"db":"prod","collection":"creator"}']);
  });

  it("refuse dropping, removing and writes the tasks do not need, even on their own collections", () => {
    expect(
      excessPrivileges(
        status([
          {
            resource: { db: "prod", collection: "payout" },
            actions: ["createIndex", "dropIndex", "remove", "update"],
          },
          {
            resource: { db: "prod", collection: "release_task" },
            actions: ["insert", "update", "dropCollection"],
          },
        ]),
        "prod",
        needed,
      ),
    ).toEqual([
      'dropIndex on {"db":"prod","collection":"payout"}',
      'remove on {"db":"prod","collection":"payout"}',
      'update on {"db":"prod","collection":"payout"}',
      'update on {"db":"prod","collection":"release_task"}',
      'dropCollection on {"db":"prod","collection":"release_task"}',
    ]);
  });

  it("refuse writes on the whole database, another database or the cluster", () => {
    expect(
      excessPrivileges(
        status([
          { resource: { db: "prod", collection: "" }, actions: ["insert"] },
          {
            resource: { db: "dev", collection: "payout" },
            actions: ["createIndex"],
          },
          { resource: { cluster: true }, actions: ["killop"] },
          { resource: { anyResource: true }, actions: ["createIndex"] },
        ]),
        "prod",
        needed,
      ),
    ).toHaveLength(4);
  });

  it("refuse a connection without a user, since it may do anything", () => {
    expect(
      excessPrivileges(
        { authInfo: { authenticatedUsers: [] } },
        "prod",
        needed,
      ),
    ).toEqual(["<no authenticated user>"]);
  });
});

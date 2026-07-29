import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma");

import { db } from "@/lib/prisma";
import { resolve } from "@/test/helpers";
import {
  bulkDeleteAdminNotifications,
  bulkMarkAdminNotificationsRead,
  createNotification,
  getAdminNotificationsForUser,
  getOrganizationOwnerUserIds,
  markAdminNotificationRead,
  markAllAdminNotificationsRead,
} from "./db";

const NOW = new Date("2026-07-28T12:00:00.000Z");
const UNREAD_FILTER = { readAt: { isSet: false } };

function notificationRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "n_1",
    type: "generic",
    title: "Something happened",
    body: null,
    entity: null,
    entityId: null,
    readAt: null,
    createdAt: NOW,
    userId: "usr_1",
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  resolve(db.notification.findMany, []);
  resolve(db.notification.count, 0);
  resolve(db.notification.updateMany, {
    count: 1,
  });
  resolve(db.notification.deleteMany, {
    count: 1,
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("createNotification", () => {
  it("forwards the unchecked create input and returns the row", async () => {
    resolve(db.notification.create, notificationRow());

    const data = {
      userId: "usr_1",
      type: "generic" as const,
      title: "Something happened",
    };
    const result = await createNotification(data);

    expect(db.notification.create).toHaveBeenCalledWith({ data });
    expect(result).toEqual(notificationRow());
  });
});

describe("getOrganizationOwnerUserIds", () => {
  it("selects the userIds of members with the owner role", async () => {
    resolve(db.member.findMany, [{ userId: "usr_a" }, { userId: "usr_b" }]);

    expect(await getOrganizationOwnerUserIds("org_1")).toEqual([
      "usr_a",
      "usr_b",
    ]);
    expect(db.member.findMany).toHaveBeenCalledWith({
      where: { organizationId: "org_1", role: "owner" },
      select: { userId: true },
    });
  });

  it("returns an empty array when there are no owners", async () => {
    resolve(db.member.findMany, []);
    expect(await getOrganizationOwnerUserIds("org_1")).toEqual([]);
  });
});

describe("getAdminNotificationsForUser", () => {
  it("lists newest first with the default limit of 30 and counts unread via the isSet filter", async () => {
    resolve(db.notification.count, 4);

    const result = await getAdminNotificationsForUser("usr_1");

    expect(db.notification.findMany).toHaveBeenCalledWith({
      where: { userId: "usr_1" },
      orderBy: { createdAt: "desc" },
      take: 30,
    });
    expect(db.notification.count).toHaveBeenCalledWith({
      where: { userId: "usr_1", ...UNREAD_FILTER },
    });
    expect(result).toEqual({ items: [], unreadCount: 4 });
  });

  it("honours an explicit limit", async () => {
    await getAdminNotificationsForUser("usr_1", { limit: 5 });

    expect(db.notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 5 }),
    );
  });

  it("omits take entirely when limit is null", async () => {
    await getAdminNotificationsForUser("usr_1", { limit: null });

    expect(db.notification.findMany).toHaveBeenCalledWith({
      where: { userId: "usr_1" },
      orderBy: { createdAt: "desc" },
    });
  });

  it("resolves campaignIds for payout notifications in one batch", async () => {
    resolve(db.notification.findMany, [
      notificationRow({ id: "n_1", entity: "payout", entityId: "po_1" }),
      notificationRow({ id: "n_2", entity: "payout", entityId: "po_2" }),
      notificationRow({ id: "n_3", entity: "invoice", entityId: "inv_1" }),
    ]);
    resolve(db.payout.findMany, [
      { id: "po_1", campaignId: "cmp_1" },
      { id: "po_2", campaignId: "cmp_2" },
    ]);

    const { items } = await getAdminNotificationsForUser("usr_1");

    expect(db.payout.findMany).toHaveBeenCalledTimes(1);
    expect(db.payout.findMany).toHaveBeenCalledWith({
      where: { id: { in: ["po_1", "po_2"] } },
      select: { id: true, campaignId: true },
    });
    expect(items.map((i) => i.campaignId)).toEqual(["cmp_1", "cmp_2", null]);
  });

  it("skips the payout query when no payout notifications are present", async () => {
    resolve(db.notification.findMany, [
      notificationRow({ entity: "invoice", entityId: "inv_1" }),
    ]);

    await getAdminNotificationsForUser("usr_1");

    expect(db.payout.findMany).not.toHaveBeenCalled();
  });

  it("maps campaignId to null for a payout whose row no longer exists", async () => {
    resolve(db.notification.findMany, [
      notificationRow({ entity: "payout", entityId: "po_gone" }),
    ]);
    resolve(db.payout.findMany, []);

    const { items } = await getAdminNotificationsForUser("usr_1");

    expect(items[0].campaignId).toBeNull();
  });

  it("ignores payout notifications without an entityId", async () => {
    resolve(db.notification.findMany, [
      notificationRow({ entity: "payout", entityId: null }),
    ]);

    const { items } = await getAdminNotificationsForUser("usr_1");

    expect(db.payout.findMany).not.toHaveBeenCalled();
    expect(items[0].campaignId).toBeNull();
  });

  it("projects rows onto the AdminNotificationItem shape", async () => {
    resolve(db.notification.findMany, [
      notificationRow({
        id: "n_1",
        type: "invoice_paid",
        title: "Invoice paid",
        body: "details",
        entity: "invoice",
        entityId: "inv_1",
        readAt: NOW,
        secretColumn: "not-exposed",
      }),
    ]);

    const { items } = await getAdminNotificationsForUser("usr_1");

    expect(items).toEqual([
      {
        id: "n_1",
        type: "invoice_paid",
        title: "Invoice paid",
        body: "details",
        entity: "invoice",
        entityId: "inv_1",
        readAt: NOW,
        createdAt: NOW,
        campaignId: null,
      },
    ]);
  });
});

describe("markAdminNotificationRead", () => {
  it("stamps readAt now, scoped to the user and still-unread rows", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);

    await markAdminNotificationRead("usr_1", "n_1");

    expect(db.notification.updateMany).toHaveBeenCalledWith({
      where: { id: "n_1", userId: "usr_1", ...UNREAD_FILTER },
      data: { readAt: NOW },
    });
  });
});

describe("markAllAdminNotificationsRead", () => {
  it("stamps readAt on every unread row of the user", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);

    await markAllAdminNotificationsRead("usr_1");

    expect(db.notification.updateMany).toHaveBeenCalledWith({
      where: { userId: "usr_1", ...UNREAD_FILTER },
      data: { readAt: NOW },
    });
  });
});

describe("bulkMarkAdminNotificationsRead", () => {
  it("no-ops on an empty id list", async () => {
    await bulkMarkAdminNotificationsRead("usr_1", []);
    expect(db.notification.updateMany).not.toHaveBeenCalled();
  });

  it("marks the given ids read, scoped to the user and unread rows", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);

    await bulkMarkAdminNotificationsRead("usr_1", ["n_1", "n_2"]);

    expect(db.notification.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ["n_1", "n_2"] }, userId: "usr_1", ...UNREAD_FILTER },
      data: { readAt: NOW },
    });
  });
});

describe("bulkDeleteAdminNotifications", () => {
  it("no-ops on an empty id list", async () => {
    await bulkDeleteAdminNotifications("usr_1", []);
    expect(db.notification.deleteMany).not.toHaveBeenCalled();
  });

  it("deletes the given ids scoped to the user, read or unread", async () => {
    await bulkDeleteAdminNotifications("usr_1", ["n_1", "n_2"]);

    expect(db.notification.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ["n_1", "n_2"] }, userId: "usr_1" },
    });
  });
});

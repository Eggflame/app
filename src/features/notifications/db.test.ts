import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  db: {
    notification: {
      create: vi.fn(),
      findMany: vi.fn(),
      count: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    member: { findMany: vi.fn() },
    payout: { findMany: vi.fn() },
  },
}));

import { db } from "@/lib/prisma";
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
  vi.mocked(db.notification.findMany).mockResolvedValue([] as never);
  vi.mocked(db.notification.count).mockResolvedValue(0 as never);
  vi.mocked(db.notification.updateMany).mockResolvedValue({
    count: 1,
  } as never);
  vi.mocked(db.notification.deleteMany).mockResolvedValue({
    count: 1,
  } as never);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("createNotification", () => {
  it("forwards the unchecked create input and returns the row", async () => {
    vi.mocked(db.notification.create).mockResolvedValue(
      notificationRow() as never,
    );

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
    vi.mocked(db.member.findMany).mockResolvedValue([
      { userId: "usr_a" },
      { userId: "usr_b" },
    ] as never);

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
    vi.mocked(db.member.findMany).mockResolvedValue([] as never);
    expect(await getOrganizationOwnerUserIds("org_1")).toEqual([]);
  });
});

describe("getAdminNotificationsForUser", () => {
  it("lists newest first with the default limit of 30 and counts unread via the isSet filter", async () => {
    vi.mocked(db.notification.count).mockResolvedValue(4 as never);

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
    vi.mocked(db.notification.findMany).mockResolvedValue([
      notificationRow({ id: "n_1", entity: "payout", entityId: "po_1" }),
      notificationRow({ id: "n_2", entity: "payout", entityId: "po_2" }),
      notificationRow({ id: "n_3", entity: "invoice", entityId: "inv_1" }),
    ] as never);
    vi.mocked(db.payout.findMany).mockResolvedValue([
      { id: "po_1", campaignId: "cmp_1" },
      { id: "po_2", campaignId: "cmp_2" },
    ] as never);

    const { items } = await getAdminNotificationsForUser("usr_1");

    expect(db.payout.findMany).toHaveBeenCalledTimes(1);
    expect(db.payout.findMany).toHaveBeenCalledWith({
      where: { id: { in: ["po_1", "po_2"] } },
      select: { id: true, campaignId: true },
    });
    expect(items.map((i) => i.campaignId)).toEqual(["cmp_1", "cmp_2", null]);
  });

  it("skips the payout query when no payout notifications are present", async () => {
    vi.mocked(db.notification.findMany).mockResolvedValue([
      notificationRow({ entity: "invoice", entityId: "inv_1" }),
    ] as never);

    await getAdminNotificationsForUser("usr_1");

    expect(db.payout.findMany).not.toHaveBeenCalled();
  });

  it("maps campaignId to null for a payout whose row no longer exists", async () => {
    vi.mocked(db.notification.findMany).mockResolvedValue([
      notificationRow({ entity: "payout", entityId: "po_gone" }),
    ] as never);
    vi.mocked(db.payout.findMany).mockResolvedValue([] as never);

    const { items } = await getAdminNotificationsForUser("usr_1");

    expect(items[0].campaignId).toBeNull();
  });

  it("ignores payout notifications without an entityId", async () => {
    vi.mocked(db.notification.findMany).mockResolvedValue([
      notificationRow({ entity: "payout", entityId: null }),
    ] as never);

    const { items } = await getAdminNotificationsForUser("usr_1");

    expect(db.payout.findMany).not.toHaveBeenCalled();
    expect(items[0].campaignId).toBeNull();
  });

  it("projects rows onto the AdminNotificationItem shape", async () => {
    vi.mocked(db.notification.findMany).mockResolvedValue([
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
    ] as never);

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

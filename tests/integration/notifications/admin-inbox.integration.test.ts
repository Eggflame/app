import { beforeEach, describe, expect, it } from "vitest";
import { adminBulkDeleteNotificationsAction } from "@/features/notifications/actions/admin-bulk-delete-notifications";
import { adminBulkMarkNotificationsReadAction } from "@/features/notifications/actions/admin-bulk-mark-notifications-read";
import { adminMarkAllNotificationsReadAction } from "@/features/notifications/actions/admin-mark-all-notifications-read";
import { adminMarkNotificationReadAction } from "@/features/notifications/actions/admin-mark-notification-read";
import { getAdminNotificationsForUser } from "@/features/notifications/db";
import { setActor } from "@/test/actor";
import { seedPayoutScenario } from "../../helpers/seed";
import { signInAsAdmin } from "../members";
import { fake } from "../stripe";
import {
  adminUserId,
  anotherUserId,
  notificationsOf,
  seedNotification,
} from "./scenario";

const EARLIER = new Date("2026-01-01T00:00:00.000Z");

function minutesAfter(base: Date, minutes: number) {
  return new Date(base.getTime() + minutes * 60_000);
}

function readState(rows: { id: string; readAt: Date | null }[]) {
  return Object.fromEntries(rows.map((row) => [row.id, row.readAt]));
}

describe("getAdminNotificationsForUser", () => {
  it("lists the user's notifications newest first and counts the unread ones", async () => {
    const userId = await adminUserId();
    const otherId = await anotherUserId();
    const older = await seedNotification(userId, { createdAt: EARLIER });
    const newer = await seedNotification(userId, {
      createdAt: minutesAfter(EARLIER, 1),
      readAt: minutesAfter(EARLIER, 2),
    });
    await seedNotification(otherId);

    const { items, unreadCount } = await getAdminNotificationsForUser(userId);

    expect(items.map((item) => item.id)).toEqual([newer, older]);
    expect(unreadCount).toBe(1);
  });

  it("returns 30 by default, the given limit, or every row for a null limit", async () => {
    const userId = await adminUserId();
    for (let i = 0; i < 32; i++) {
      await seedNotification(userId, { createdAt: minutesAfter(EARLIER, i) });
    }

    const byDefault = await getAdminNotificationsForUser(userId);
    const limited = await getAdminNotificationsForUser(userId, { limit: 5 });
    const all = await getAdminNotificationsForUser(userId, { limit: null });

    expect(byDefault.items).toHaveLength(30);
    expect(limited.items).toHaveLength(5);
    expect(all.items).toHaveLength(32);
    expect(all.unreadCount).toBe(32);
  });

  it("links a payout notification to the payout's campaign", async () => {
    const userId = await adminUserId();
    const scenario = await seedPayoutScenario(fake.client);
    await seedNotification(userId, {
      type: "transfer_failed",
      title: "Transfer failed",
      entity: "payout",
      entityId: scenario.payoutId,
    });

    const { items } = await getAdminNotificationsForUser(userId);

    expect(items).toEqual([
      {
        id: expect.any(String),
        type: "transfer_failed",
        title: "Transfer failed",
        body: null,
        entity: "payout",
        entityId: scenario.payoutId,
        readAt: null,
        createdAt: expect.any(Date),
        campaignId: scenario.campaign.campaignId,
      },
    ]);
  });

  it("gives no campaign for a deleted payout, a payout without id, or another entity with a payout id", async () => {
    const userId = await adminUserId();
    const scenario = await seedPayoutScenario(fake.client);
    await seedNotification(userId, {
      entity: "payout",
      entityId: "65a0c0ffee0000000000beef",
    });
    await seedNotification(userId, { entity: "payout" });
    await seedNotification(userId, {
      entity: "campaign",
      entityId: scenario.payoutId,
      createdAt: minutesAfter(EARLIER, 1),
    });
    await seedNotification(userId, {
      entity: "payout",
      entityId: scenario.payoutId,
      createdAt: EARLIER,
    });

    const { items } = await getAdminNotificationsForUser(userId);

    expect(items.map((item) => item.campaignId)).toEqual([
      null,
      null,
      null,
      scenario.campaign.campaignId,
    ]);
  });
});

describe("the admin inbox actions", () => {
  let userId: string;
  let otherId: string;

  beforeEach(async () => {
    signInAsAdmin();
    userId = await adminUserId();
    otherId = await anotherUserId();
  });

  it("marks one of the admin's notifications read and leaves the rest", async () => {
    const target = await seedNotification(userId);
    const untouched = await seedNotification(userId);
    const foreign = await seedNotification(otherId);

    const result = await adminMarkNotificationReadAction({ id: target });

    expect(result).toEqual({ data: { ok: true } });
    const state = readState(await notificationsOf(userId));
    expect(state[target]).toBeInstanceOf(Date);
    expect(state[untouched]).toBeNull();
    expect(readState(await notificationsOf(otherId))[foreign]).toBeNull();
  });

  it("never marks another user's notification", async () => {
    const foreign = await seedNotification(otherId);

    await adminMarkNotificationReadAction({ id: foreign });

    expect(readState(await notificationsOf(otherId))[foreign]).toBeNull();
  });

  it("keeps the first read time of a notification read before", async () => {
    const read = await seedNotification(userId, { readAt: EARLIER });

    await adminMarkNotificationReadAction({ id: read });
    await adminMarkAllNotificationsReadAction({});
    await adminBulkMarkNotificationsReadAction({ ids: [read] });

    expect(readState(await notificationsOf(userId))[read]).toEqual(EARLIER);
  });

  it("marks all of the admin's notifications read, and nobody else's", async () => {
    await seedNotification(userId);
    await seedNotification(userId);
    const foreign = await seedNotification(otherId);

    const result = await adminMarkAllNotificationsReadAction({});

    expect(result).toEqual({ data: { ok: true } });
    expect(
      (await notificationsOf(userId)).every((row) => row.readAt !== null),
    ).toBe(true);
    expect(readState(await notificationsOf(otherId))[foreign]).toBeNull();
  });

  it("marks only the selected notifications of the admin read", async () => {
    const first = await seedNotification(userId);
    const second = await seedNotification(userId);
    const unselected = await seedNotification(userId);
    const foreign = await seedNotification(otherId);

    const result = await adminBulkMarkNotificationsReadAction({
      ids: [first, second, foreign],
    });

    expect(result).toEqual({ data: { ok: true, count: 3 } });
    const state = readState(await notificationsOf(userId));
    expect(state[first]).toBeInstanceOf(Date);
    expect(state[second]).toBeInstanceOf(Date);
    expect(state[unselected]).toBeNull();
    expect(readState(await notificationsOf(otherId))[foreign]).toBeNull();
  });

  it("deletes only the selected notifications of the admin, read or unread", async () => {
    const unread = await seedNotification(userId);
    const read = await seedNotification(userId, { readAt: EARLIER });
    const kept = await seedNotification(userId);
    const foreign = await seedNotification(otherId);

    const result = await adminBulkDeleteNotificationsAction({
      ids: [unread, read, foreign],
    });

    expect(result).toEqual({ data: { ok: true, count: 3 } });
    expect((await notificationsOf(userId)).map((row) => row.id)).toEqual([
      kept,
    ]);
    expect((await notificationsOf(otherId)).map((row) => row.id)).toEqual([
      foreign,
    ]);
  });

  it.each([
    ["no ids", []],
    ["more than 500 ids", Array.from({ length: 501 }, (_, i) => `id_${i}`)],
    ["an empty id", [""]],
  ])("rejects a bulk request with %s", async (_, ids) => {
    const kept = await seedNotification(userId);

    const marked = await adminBulkMarkNotificationsReadAction({ ids });
    const deleted = await adminBulkDeleteNotificationsAction({ ids });

    expect(marked).toHaveProperty("validationErrors");
    expect(deleted).toHaveProperty("validationErrors");
    expect(readState(await notificationsOf(userId))).toEqual({ [kept]: null });
  });

  it("rejects marking an empty id", async () => {
    expect(await adminMarkNotificationReadAction({ id: "" })).toHaveProperty(
      "validationErrors",
    );
  });

  it("refuses every inbox action to a non-admin", async () => {
    const kept = await seedNotification(userId);
    setActor({ role: "user" });

    const results = [
      await adminMarkNotificationReadAction({ id: kept }),
      await adminMarkAllNotificationsReadAction({}),
      await adminBulkMarkNotificationsReadAction({ ids: [kept] }),
      await adminBulkDeleteNotificationsAction({ ids: [kept] }),
    ];

    expect(results).toEqual(
      Array.from({ length: 4 }, () => ({ serverError: "Unauthorized" })),
    );
    expect(readState(await notificationsOf(userId))).toEqual({ [kept]: null });
  });
});

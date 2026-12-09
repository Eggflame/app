import { describe, expect, it } from "vitest";
import { emitAdminEvent } from "@/features/notifications/admin";
import {
  emitNotification,
  emitNotificationToOrganizationOwners,
} from "@/features/notifications/emit";
import { prisma } from "../../helpers/db";
import { seedOrganizationMember } from "../../helpers/seed";
import { captureLogs } from "../logs";
import { adminUserId, anotherUserId, notificationsOf } from "./scenario";

async function organizationWith(roles: ("owner" | "admin" | "member")[]) {
  const organization = await prisma.organization.create({
    data: {
      name: "Org",
      slug: `org-${Math.random().toString(36).slice(2)}`,
      createdAt: new Date(),
    },
  });
  const members = [];
  for (const role of roles) {
    members.push({
      role,
      ...(await seedOrganizationMember(organization.id, role)),
    });
  }
  return { organizationId: organization.id, members };
}

describe("emitNotification", () => {
  it("stores a valid notification and returns the row", async () => {
    const userId = await anotherUserId();

    const row = await emitNotification({
      userId,
      type: "invoice_paid",
      title: "Invoice paid",
      body: "Paid in full",
      entity: "invoice",
      entityId: "inv_ref",
    });

    expect(await notificationsOf(userId)).toEqual([
      expect.objectContaining({
        id: row?.id,
        type: "invoice_paid",
        title: "Invoice paid",
        body: "Paid in full",
        entity: "invoice",
        entityId: "inv_ref",
        readAt: null,
      }),
    ]);
  });

  it("stores omitted optional fields as null", async () => {
    const userId = await anotherUserId();

    await emitNotification({ userId, type: "generic", title: "Hello" });

    expect(await notificationsOf(userId)).toEqual([
      expect.objectContaining({ body: null, entity: null, entityId: null }),
    ]);
  });

  it.each([
    ["an unknown type", { type: "made_up", title: "Hello" }],
    ["an empty title", { type: "generic", title: "" }],
  ])("skips %s with a warning and stores nothing", async (_, fields) => {
    const userId = await anotherUserId();
    const logged = captureLogs();

    const row = await emitNotification({ userId, ...fields } as never);

    expect(row).toBeNull();
    expect(await prisma.notification.count()).toBe(0);
    expect(logged()).toContain(
      "emitNotification received invalid input; skipping",
    );
    expect(logged()).toContain(userId);
  });

  it("skips an empty user id", async () => {
    expect(
      await emitNotification({ userId: "", type: "generic", title: "Hello" }),
    ).toBeNull();
    expect(await prisma.notification.count()).toBe(0);
  });

  it("swallows a failed write with a warning and returns null", async () => {
    const logged = captureLogs();

    const row = await emitNotification({
      userId: "not-an-object-id",
      type: "generic",
      title: "Hello",
    });

    expect(row).toBeNull();
    expect(await prisma.notification.count()).toBe(0);
    expect(logged()).toContain("Failed to persist notification");
    expect(logged()).toContain("not-an-object-id");
  });
});

describe("emitNotificationToOrganizationOwners", () => {
  it("notifies every owner of the organization and nobody else", async () => {
    const target = await organizationWith([
      "owner",
      "admin",
      "owner",
      "member",
    ]);
    const other = await organizationWith(["owner"]);

    const rows = await emitNotificationToOrganizationOwners(
      target.organizationId,
      { type: "transfer_failed", title: "Transfer failed" },
    );

    expect(rows).toHaveLength(2);
    const owners = target.members
      .filter((m) => m.role === "owner")
      .map((m) => m.userId)
      .sort();
    const notified = (await prisma.notification.findMany())
      .map((n) => n.userId)
      .sort();
    expect(notified).toEqual(owners);
    expect(await notificationsOf(other.members[0].userId)).toEqual([]);
  });

  it("returns an empty list for an organization without owners", async () => {
    const target = await organizationWith(["member"]);

    expect(
      await emitNotificationToOrganizationOwners(target.organizationId, {
        type: "generic",
        title: "Hello",
      }),
    ).toEqual([]);
    expect(await prisma.notification.count()).toBe(0);
  });
});

describe("emitAdminEvent", () => {
  it("notifies the owners of the platform organization only", async () => {
    const outsider = await organizationWith(["owner"]);

    const rows = await emitAdminEvent({
      type: "creator_verified",
      title: "Creator verified",
    });

    expect(rows).toHaveLength(1);
    expect(await notificationsOf(await adminUserId())).toEqual([
      expect.objectContaining({
        type: "creator_verified",
        title: "Creator verified",
      }),
    ]);
    expect(await notificationsOf(outsider.members[0].userId)).toEqual([]);
  });

  it("skips with a warning when there is no platform", async () => {
    await prisma.platform.deleteMany();
    const logged = captureLogs();

    const result = await emitAdminEvent({
      type: "generic",
      title: "Inbox missing probe",
    });

    expect(result).toBeNull();
    expect(await prisma.notification.count()).toBe(0);
    expect(logged()).toContain(
      "emitAdminEvent: no Platform row found; skipping admin notification",
    );
    expect(logged()).toContain("Inbox missing probe");
  });
});

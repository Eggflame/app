import { describe, expect, it } from "vitest";
import { NotificationType as PrismaNotificationType } from "@/generated/prisma/enums";
import {
  bulkNotificationIdsSchema,
  emitNotificationSchema,
  markNotificationReadSchema,
  notificationTypeSchema,
} from "./schema";

describe("notificationTypeSchema", () => {
  it("stays in sync with the Prisma-generated NotificationType enum", () => {
    expect(new Set(notificationTypeSchema.options)).toEqual(
      new Set(Object.values(PrismaNotificationType)),
    );
  });

  it("accepts every Prisma enum value", () => {
    for (const value of Object.values(PrismaNotificationType)) {
      expect(notificationTypeSchema.safeParse(value).success).toBe(true);
    }
  });

  it("rejects unknown types", () => {
    expect(notificationTypeSchema.safeParse("payout_released").success).toBe(
      false,
    );
    expect(notificationTypeSchema.safeParse("").success).toBe(false);
  });
});

describe("emitNotificationSchema", () => {
  const valid = {
    userId: "usr_1",
    type: "invoice_paid",
    title: "Invoice paid",
  };

  it("accepts the minimal required payload", () => {
    const result = emitNotificationSchema.safeParse(valid);

    expect(result.success).toBe(true);
    expect(result.data).toEqual(valid);
  });

  it("accepts the optional body and entity fields", () => {
    const result = emitNotificationSchema.safeParse({
      ...valid,
      body: "Campaign One was paid",
      entity: "campaign",
      entityId: "cam_1",
    });

    expect(result.success).toBe(true);
  });

  it("rejects an empty userId or title", () => {
    expect(
      emitNotificationSchema.safeParse({ ...valid, userId: "" }).success,
    ).toBe(false);
    expect(
      emitNotificationSchema.safeParse({ ...valid, title: "" }).success,
    ).toBe(false);
  });

  it("rejects a missing or unknown type", () => {
    expect(
      emitNotificationSchema.safeParse({ userId: "usr_1", title: "Hi" })
        .success,
    ).toBe(false);
    expect(
      emitNotificationSchema.safeParse({ ...valid, type: "nope" }).success,
    ).toBe(false);
  });

  it("allows empty strings for the optional body and entity fields", () => {
    expect(
      emitNotificationSchema.safeParse({ ...valid, body: "", entityId: "" })
        .success,
    ).toBe(true);
  });
});

describe("markNotificationReadSchema", () => {
  it("requires a non-empty id", () => {
    expect(markNotificationReadSchema.safeParse({ id: "n_1" }).success).toBe(
      true,
    );
    expect(markNotificationReadSchema.safeParse({ id: "" }).success).toBe(
      false,
    );
  });
});

describe("bulkNotificationIdsSchema", () => {
  function idsOfLength(n: number) {
    return { ids: Array.from({ length: n }, (_, i) => `n_${i}`) };
  }

  it("rejects an empty list", () => {
    expect(bulkNotificationIdsSchema.safeParse(idsOfLength(0)).success).toBe(
      false,
    );
  });

  it("accepts a single id", () => {
    expect(bulkNotificationIdsSchema.safeParse(idsOfLength(1)).success).toBe(
      true,
    );
  });

  it("accepts exactly 500 ids", () => {
    expect(bulkNotificationIdsSchema.safeParse(idsOfLength(500)).success).toBe(
      true,
    );
  });

  it("rejects 501 ids", () => {
    expect(bulkNotificationIdsSchema.safeParse(idsOfLength(501)).success).toBe(
      false,
    );
  });

  it("rejects a list containing an empty id", () => {
    expect(
      bulkNotificationIdsSchema.safeParse({ ids: ["n_1", ""] }).success,
    ).toBe(false);
  });
});

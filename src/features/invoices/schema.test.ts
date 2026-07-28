import { describe, expect, it } from "vitest";
import { createInvoiceSchema } from "./schema";

const base = { campaignId: "cam_1", amount: 100 };

describe("createInvoiceSchema", () => {
  it("accepts the minimal payload", () => {
    const result = createInvoiceSchema.safeParse(base);

    expect(result.success).toBe(true);
    expect(result.data).toEqual(base);
  });

  it("requires a non-empty campaignId", () => {
    const result = createInvoiceSchema.safeParse({ ...base, campaignId: "" });

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe("Campaign is required");
  });

  describe("amount", () => {
    it("accepts the minimum of 1", () => {
      expect(
        createInvoiceSchema.safeParse({ ...base, amount: 1 }).success,
      ).toBe(true);
    });

    it("rejects 0.5 - below the €1 minimum", () => {
      const result = createInvoiceSchema.safeParse({ ...base, amount: 0.5 });

      expect(result.success).toBe(false);
      expect(result.error?.issues.map((i) => i.message)).toEqual([
        "Minimum amount is €1",
      ]);
    });

    it("reports both the positive and minimum messages for 0", () => {
      const result = createInvoiceSchema.safeParse({ ...base, amount: 0 });

      expect(result.success).toBe(false);
      expect(result.error?.issues.map((i) => i.message)).toEqual([
        "Amount must be positive",
        "Minimum amount is €1",
      ]);
    });

    it("rejects negative amounts", () => {
      expect(
        createInvoiceSchema.safeParse({ ...base, amount: -1 }).success,
      ).toBe(false);
    });

    it("accepts non-integer amounts above the minimum", () => {
      expect(
        createInvoiceSchema.safeParse({ ...base, amount: 1.5 }).success,
      ).toBe(true);
    });

    it("does not coerce numeric strings", () => {
      expect(
        createInvoiceSchema.safeParse({ ...base, amount: "100" }).success,
      ).toBe(false);
    });
  });

  describe("dueDate", () => {
    it("is optional", () => {
      const result = createInvoiceSchema.safeParse(base);

      expect(result.success).toBe(true);
      expect(result.data?.dueDate).toBeUndefined();
    });

    it("coerces an ISO date string", () => {
      const result = createInvoiceSchema.safeParse({
        ...base,
        dueDate: "2026-01-01",
      });

      expect(result.success).toBe(true);
      expect(result.data?.dueDate?.toISOString()).toBe(
        "2026-01-01T00:00:00.000Z",
      );
    });

    it("accepts a Date instance unchanged", () => {
      const dueDate = new Date("2026-03-15T12:00:00.000Z");
      const result = createInvoiceSchema.safeParse({ ...base, dueDate });

      expect(result.data?.dueDate?.toISOString()).toBe(dueDate.toISOString());
    });

    it("rejects garbage strings", () => {
      expect(
        createInvoiceSchema.safeParse({ ...base, dueDate: "not-a-date" })
          .success,
      ).toBe(false);
      expect(
        createInvoiceSchema.safeParse({ ...base, dueDate: "" }).success,
      ).toBe(false);
    });

    it("silently coerces null and 0 to the unix epoch", () => {
      expect(
        createInvoiceSchema
          .safeParse({ ...base, dueDate: null })
          .data?.dueDate?.toISOString(),
      ).toBe("1970-01-01T00:00:00.000Z");
      expect(
        createInvoiceSchema
          .safeParse({ ...base, dueDate: 0 })
          .data?.dueDate?.toISOString(),
      ).toBe("1970-01-01T00:00:00.000Z");
    });

    it("coerces epoch milliseconds", () => {
      expect(
        createInvoiceSchema
          .safeParse({ ...base, dueDate: 1_735_689_600_000 })
          .data?.dueDate?.toISOString(),
      ).toBe("2025-01-01T00:00:00.000Z");
    });
  });
});

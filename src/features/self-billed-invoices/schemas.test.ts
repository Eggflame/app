import { describe, expect, it } from "vitest";
import { retrySelfBilledInvoiceSchema } from "./schemas";

describe("retrySelfBilledInvoiceSchema", () => {
  it("accepts a non-empty payoutId", () => {
    expect(retrySelfBilledInvoiceSchema.parse({ payoutId: "po_1" })).toEqual({
      payoutId: "po_1",
    });
  });

  it("rejects an empty payoutId with the domain message", () => {
    const result = retrySelfBilledInvoiceSchema.safeParse({ payoutId: "" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.message).toBe("Payout ID is required");
    }
  });

  it("rejects a missing payoutId", () => {
    expect(retrySelfBilledInvoiceSchema.safeParse({}).success).toBe(false);
  });

  it("rejects a non-string payoutId", () => {
    expect(
      retrySelfBilledInvoiceSchema.safeParse({ payoutId: 42 as never }).success,
    ).toBe(false);
  });

  it("strips unknown keys", () => {
    expect(
      retrySelfBilledInvoiceSchema.parse({
        payoutId: "po_1",
        extra: "ignored",
      } as never),
    ).toEqual({ payoutId: "po_1" });
  });
});

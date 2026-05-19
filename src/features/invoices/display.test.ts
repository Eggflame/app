import { describe, expect, it } from "vitest";
import { projectInvoiceForDisplay } from "./display";

const base = {
  currency: "EUR",
  amountDueCents: 120000,
  amountPaidCents: 0,
  paidAt: null,
  campaignTotalCents: 120000,
};

describe("projectInvoiceForDisplay", () => {
  it("draft: shows 'Pending finalization' + expected total from the campaign, never €0.00", () => {
    const out = projectInvoiceForDisplay({
      ...base,
      status: "draft",
      amountDueCents: 0, // Stripe leaves draft amount_due at 0 until finalisation
      amountPaidCents: 0,
    });
    expect(out.statusKey).toBe("draft");
    expect(out.primary).toBe("Pending finalization");
    expect(out.secondary).toMatch(/Expected:\s*€\s?1,200\.00/);
    expect(out.isMoneyPrimary).toBe(false);
  });

  it("open: primary is amountDue formatted, secondary is 'Awaiting payment'", () => {
    const out = projectInvoiceForDisplay({ ...base, status: "open" });
    expect(out.statusKey).toBe("open");
    expect(out.primary).toMatch(/€\s?1,200\.00/);
    expect(out.secondary).toBe("Awaiting payment");
    expect(out.isMoneyPrimary).toBe(true);
  });

  it("paid: primary is amountPaid formatted, secondary names the paid date", () => {
    const out = projectInvoiceForDisplay({
      ...base,
      status: "paid",
      amountDueCents: 0,
      amountPaidCents: 120000,
      paidAt: new Date("2026-03-14T10:00:00Z"),
    });
    expect(out.statusKey).toBe("paid");
    expect(out.primary).toMatch(/€\s?1,200\.00/);
    expect(out.secondary).toMatch(/Paid on/);
    expect(out.isMoneyPrimary).toBe(true);
  });

  it("paid without paidAt: still says 'Paid' rather than crashing", () => {
    const out = projectInvoiceForDisplay({
      ...base,
      status: "paid",
      amountPaidCents: 100,
      paidAt: null,
    });
    expect(out.secondary).toBe("Paid");
  });

  it("void: surfaces the dead state with the prior amount as context", () => {
    const out = projectInvoiceForDisplay({ ...base, status: "void" });
    expect(out.statusKey).toBe("void");
    expect(out.primary).toBe("Voided");
    expect(out.secondary).toMatch(/Was:/);
    expect(out.isMoneyPrimary).toBe(false);
  });

  it("uncollectible: surfaces the dead state with prior amount", () => {
    const out = projectInvoiceForDisplay({ ...base, status: "uncollectible" });
    expect(out.statusKey).toBe("uncollectible");
    expect(out.primary).toBe("Uncollectible");
    expect(out.secondary).toMatch(/Was:/);
  });

  it.each([
    null,
    "",
    "garbage",
    "deleted",
  ])("unknown status (%s) collapses to safe '—' primary", (status) => {
    const out = projectInvoiceForDisplay({
      ...base,
      status: status as string | null,
    });
    expect(out.statusKey).toBe("unknown");
    expect(out.primary).toBe("—");
    expect(out.secondary).toBe(null);
  });

  it("respects non-EUR currency in the formatted amount", () => {
    const out = projectInvoiceForDisplay({
      ...base,
      status: "open",
      currency: "USD",
      amountDueCents: 50000,
    });
    expect(out.primary).toMatch(/\$\s?500\.00|US\$\s?500\.00/);
  });
});

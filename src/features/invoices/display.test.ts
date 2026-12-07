import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  invoiceActionAvailability,
  invoiceDatesLine,
  invoiceIsOverdue,
  projectInvoiceForDisplay,
} from "./display";

const base = {
  currency: "EUR",
  amountDueCents: 120000,
  amountPaidCents: 0,
  paidAt: null,
  campaignTotalCents: 120000,
  taxCents: null,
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

  it("open with no synced amount: shows a placeholder, not €0.00", () => {
    const out = projectInvoiceForDisplay({
      ...base,
      status: "open",
      amountDueCents: null,
    });
    expect(out.primary).toBe("–");
    expect(out.isMoneyPrimary).toBe(false);
  });

  it.each(["void", "uncollectible"])(
    "%s with no synced amount: drops the 'Was:' line",
    (status) => {
      const out = projectInvoiceForDisplay({
        ...base,
        status,
        amountDueCents: null,
      });
      expect(out.secondary).toBeNull();
    },
  );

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

  it.each([null, "", "garbage", "deleted"])(
    "unknown status (%s) collapses to safe '—' primary",
    (status) => {
      const out = projectInvoiceForDisplay({
        ...base,
        status: status as string | null,
      });
      expect(out.statusKey).toBe("unknown");
      expect(out.primary).toBe("—");
      expect(out.secondary).toBe(null);
    },
  );

  it("respects non-EUR currency in the formatted amount", () => {
    const out = projectInvoiceForDisplay({
      ...base,
      status: "open",
      currency: "USD",
      amountDueCents: 50000,
    });
    expect(out.primary).toMatch(/\$\s?500\.00|US\$\s?500\.00/);
  });

  it("open: notes 21% VAT in the secondary caption when tax was charged", () => {
    const out = projectInvoiceForDisplay({
      ...base,
      status: "open",
      taxCents: 21000,
    });
    expect(out.secondary).toBe("Awaiting payment (incl. 21% VAT)");
  });

  it("paid: notes 21% VAT alongside the paid date when tax was charged", () => {
    const out = projectInvoiceForDisplay({
      ...base,
      status: "paid",
      amountPaidCents: 120000,
      paidAt: new Date("2026-03-14T10:00:00Z"),
      taxCents: 21000,
    });
    expect(out.secondary).toMatch(/^Paid on .* \(incl\. 21% VAT\)$/);
  });

  it("does not mention VAT when tax is zero or null", () => {
    expect(
      projectInvoiceForDisplay({ ...base, status: "open", taxCents: 0 })
        .secondary,
    ).toBe("Awaiting payment");
    expect(
      projectInvoiceForDisplay({ ...base, status: "open", taxCents: null })
        .secondary,
    ).toBe("Awaiting payment");
  });
});

describe("invoiceActionAvailability", () => {
  it("draft: void is not available", () => {
    expect(invoiceActionAvailability("draft")).toEqual({
      voidInvoice: false,
    });
  });

  it.each(["open", "uncollectible"])("%s: void is available", (status) => {
    expect(invoiceActionAvailability(status)).toEqual({ voidInvoice: true });
  });

  it("paid: no action is available", () => {
    expect(invoiceActionAvailability("paid")).toEqual({ voidInvoice: false });
  });

  it("void: no action is available", () => {
    expect(invoiceActionAvailability("void")).toEqual({ voidInvoice: false });
  });

  it("unrecognised status: nothing is available", () => {
    expect(invoiceActionAvailability("garbage")).toEqual({
      voidInvoice: false,
    });
  });
});

describe("invoiceIsOverdue", () => {
  const now = new Date("2026-03-15T00:00:00Z");

  it("open with a due date in the past: overdue", () => {
    expect(
      invoiceIsOverdue("open", new Date("2026-03-01T00:00:00Z"), now),
    ).toBe(true);
  });

  it("open with a due date in the future: not overdue", () => {
    expect(
      invoiceIsOverdue("open", new Date("2026-04-01T00:00:00Z"), now),
    ).toBe(false);
  });

  it("open with a null due date: not overdue", () => {
    expect(invoiceIsOverdue("open", null, now)).toBe(false);
  });

  it.each(["draft", "paid", "void", "uncollectible"])(
    "%s with a due date in the past: not overdue (only 'open' can be overdue)",
    (status) => {
      expect(
        invoiceIsOverdue(status, new Date("2026-03-01T00:00:00Z"), now),
      ).toBe(false);
    },
  );

  it("defaults `now` to the current time when omitted", () => {
    const farPast = new Date("2000-01-01T00:00:00Z");
    expect(invoiceIsOverdue("open", farPast)).toBe(true);
  });
});

describe("invoiceDatesLine", () => {
  const createdAt = new Date("2026-03-01T00:00:00Z");
  const dueDate = new Date("2026-03-31T00:00:00Z");
  const paidAt = new Date("2026-03-14T10:00:00Z");
  const now = new Date("2026-03-15T00:00:00Z");

  beforeEach(() => {
    vi.useFakeTimers({ now });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("draft: not yet sent, no dates to show", () => {
    expect(
      invoiceDatesLine({ status: "draft", createdAt, dueDate, paidAt: null }),
    ).toBe("Not sent yet");
  });

  it("open with a due date: sent + due sentence", () => {
    const line = invoiceDatesLine({
      status: "open",
      createdAt,
      dueDate,
      paidAt: null,
    });
    expect(line).toMatch(/^Sent .+, due .+$/);
  });

  it("open without a due date: falls back to just 'Sent'", () => {
    const line = invoiceDatesLine({
      status: "open",
      createdAt,
      dueDate: null,
      paidAt: null,
    });
    expect(line).toMatch(/^Sent .+$/);
    expect(line).not.toContain("due");
  });

  it("open with a due date in the past: overdue sentence overrides", () => {
    const pastDue = new Date("2026-03-01T00:00:00Z");
    const line = invoiceDatesLine(
      { status: "open", createdAt, dueDate: pastDue, paidAt: null },
      undefined,
    );
    expect(invoiceIsOverdue("open", pastDue, now)).toBe(true);
    expect(line).toMatch(/^Overdue since .+$/);
  });

  it("paid with a paid date: paid sentence", () => {
    const line = invoiceDatesLine({
      status: "paid",
      createdAt,
      dueDate,
      paidAt,
    });
    expect(line).toMatch(/^Paid .+$/);
  });

  it("paid without a paid date: falls back to bare 'Paid'", () => {
    expect(
      invoiceDatesLine({ status: "paid", createdAt, dueDate, paidAt: null }),
    ).toBe("Paid");
  });

  it("void: bare 'Voided'", () => {
    expect(
      invoiceDatesLine({ status: "void", createdAt, dueDate, paidAt: null }),
    ).toBe("Voided");
  });

  it("uncollectible: bare 'Marked uncollectible'", () => {
    expect(
      invoiceDatesLine({
        status: "uncollectible",
        createdAt,
        dueDate,
        paidAt: null,
      }),
    ).toBe("Marked uncollectible");
  });

  it.each(["", "unknown", "deleted"])(
    "unrecognised status (%s): empty line",
    (status) => {
      expect(
        invoiceDatesLine({ status, createdAt, dueDate, paidAt: null }),
      ).toBe("");
    },
  );
});

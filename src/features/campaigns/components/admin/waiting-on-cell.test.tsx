import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PLACEHOLDER_GLYPH } from "@/components/shared/placeholder";
import { deriveWaitingOn } from "@/features/campaigns/waiting-on";
import { WaitingOnCell } from "./waiting-on-cell";

describe("WaitingOnCell", () => {
  it('the campaigns table "Waiting on" column shows the blocked state for a payouts-blocked campaign', () => {
    const value = deriveWaitingOn({
      status: "active",
      archived: false,
      invoice: {
        stripeInvoiceStatus: "paid",
        fundsAvailableAt: null,
        amountRefunded: null,
        amountCredited: 1_000,
      },
      lineItems: [
        {
          amount: 10_000,
          deliverable: { status: "approved" },
          payout: { stripeTransferId: null, selfBillingStatus: "pending" },
        },
      ],
    });
    expect(renderToString(<WaitingOnCell value={value} />)).toContain(
      "Payout blocked",
    );
  });

  it.each([
    [{ kind: "fix-invoice" }, "destructive"],
    [{ kind: "fix-self-billing" }, "destructive"],
    [{ kind: "blocked", count: 2 }, "destructive"],
    [{ kind: "release", count: 1 }, "primary"],
    [{ kind: "review", count: 2 }, "primary"],
    [{ kind: "invoice" }, "muted"],
  ] as const)("shows %o in the %s tone", (value, tone) => {
    expect(renderToString(<WaitingOnCell value={value} />)).toContain(
      `data-tone="${tone}"`,
    );
  });

  it("gives each tone its own icon shape, hidden from screen readers", () => {
    const icons = (
      [
        { kind: "fix-invoice" },
        { kind: "review", count: 1 },
        { kind: "invoice" },
      ] as const
    ).map((value) => {
      const html = renderToString(<WaitingOnCell value={value} />);
      expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
      return html.match(/lucide-[\w-]+/)?.[0];
    });
    expect(new Set(icons).size).toBe(3);
  });

  it("shows nothing to do as the plain dash, with no icon", () => {
    const html = renderToString(<WaitingOnCell value={null} />);
    expect(html).toContain(PLACEHOLDER_GLYPH);
    expect(html).not.toContain("<svg");
  });
});

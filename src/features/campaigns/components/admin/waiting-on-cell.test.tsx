import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PLACEHOLDER_GLYPH } from "@/components/shared/placeholder";
import { deriveWaitingOn } from "@/features/campaigns/waiting-on";
import { asCents } from "@/lib/money";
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
        amountCredited: asCents(1_000),
      },
      lineItems: [
        {
          amount: asCents(10_000),
          deliverable: { status: "approved" },
          payout: {
            stripeTransferId: null,
            stripeTransferAmount: null,
            transferAmountReversed: null,
            selfBillingStatus: "pending",
          },
        },
      ],
    });
    expect(renderToString(<WaitingOnCell value={value} />)).toContain(
      "Payout blocked",
    );
  });

  it.each([
    [{ kind: "fix-invoice" }, "destructive", "bg-destructive"],
    [{ kind: "fix-self-billing" }, "destructive", "bg-destructive"],
    [{ kind: "blocked", count: 2 }, "destructive", "bg-destructive"],
    [{ kind: "release", count: 1 }, "primary", "bg-foreground"],
    [{ kind: "review", count: 2 }, "primary", "bg-foreground"],
    [{ kind: "invoice" }, "muted", "bg-secondary"],
  ] as const)("shows %o in the %s tone with a %s tile", (value, tone, tile) => {
    const html = renderToString(<WaitingOnCell value={value} />);
    expect(html).toContain(`data-tone="${tone}"`);
    expect(html).toMatch(new RegExp(`<span class="[^"]*\\b${tile}\\b`));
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
      return html.match(/<path d="([^"]+)"/)?.[1];
    });
    expect(new Set(icons).size).toBe(3);
  });

  it("shows nothing to do as the plain dash, with no icon", () => {
    const html = renderToString(<WaitingOnCell value={null} />);
    expect(html).toContain(PLACEHOLDER_GLYPH);
    expect(html).not.toContain("<svg");
  });
});

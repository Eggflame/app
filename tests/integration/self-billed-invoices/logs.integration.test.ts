import { describe, expect, it } from "vitest";
import { adminRetrySelfBilledInvoiceAction } from "@/features/self-billed-invoices/actions/admin-retry";
import { STRIPE_ROUTES } from "../../fakes";
import { captureLogs, logEntries } from "../logs";
import { fake } from "../stripe";
import { failedIssuance, selfBilledInvoices } from "./scenario";

describe("what self-billed invoice issuance logs", () => {
  it("names the payout, the invoice and the creator's account for the draft and the issue", async () => {
    const scenario = await failedIssuance();
    const logged = captureLogs();

    await adminRetrySelfBilledInvoiceAction({ payoutId: scenario.payoutId });

    const [invoice] = selfBilledInvoices(scenario.payoutId);
    expect(logEntries(logged)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          severity: "INFO",
          message: "Created self-billed creator invoice draft",
          payoutId: scenario.payoutId,
          stripeInvoiceId: invoice.id,
          stripeAccountId: scenario.stripeAccountId,
          vatTreatment: "none",
        }),
        expect.objectContaining({
          severity: "INFO",
          message: "Issued self-billed creator invoice",
          payoutId: scenario.payoutId,
          stripeInvoiceId: invoice.id,
          stripeAccountId: scenario.stripeAccountId,
        }),
        expect.objectContaining({
          severity: "INFO",
          message: "Retry: self-billed invoice issued successfully",
          payoutId: scenario.payoutId,
        }),
      ]),
    );
    expect(logged()).not.toContain("failed again");
  });

  it("logs the payout and the error when the retry fails again", async () => {
    const scenario = await failedIssuance();
    await fake.client.failNext(STRIPE_ROUTES.createInvoice, { status: 400 });
    const logged = captureLogs();

    await adminRetrySelfBilledInvoiceAction({ payoutId: scenario.payoutId });

    expect(logEntries(logged)).toContainEqual(
      expect.objectContaining({
        severity: "ERROR",
        message: "Retry: self-billed invoice issuance failed again",
        payoutId: scenario.payoutId,
        error: expect.anything(),
      }),
    );
    expect(logged()).not.toContain("issued successfully");
  });
});

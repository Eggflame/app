import { describe, it } from "vitest";
import { adminReleaseSinglePayoutAction } from "@/features/payouts/actions/admin-release-single-payout";
import {
  type SeedCreatorOptions,
  seedCreatorWithVerifiedConnect,
  seedPayoutScenario,
} from "../../helpers/seed";
import { fake } from "../stripe";
import {
  expectGolden,
  Stabilizer,
  stableJson,
  stripeRequestLog,
} from "./golden";

const TREATMENTS: { name: string; creator: SeedCreatorOptions }[] = [
  { name: "none", creator: { taxCountry: "DE" } },
  {
    name: "nl_vat",
    creator: { taxCountry: "NL", taxIdTypes: ["nl_kvk", "nl_vat"] },
  },
  {
    name: "reverse_charge",
    creator: { taxCountry: "FR", taxIdTypes: ["fr_vat"] },
  },
];

describe("the self-billed invoice document of a released payout", () => {
  for (const { name, creator } of TREATMENTS) {
    it(`VAT treatment ${name}`, async () => {
      const scenario = await seedPayoutScenario(fake.client, {
        invoiceStatus: "paid",
        deliverableApproved: true,
        creator: await seedCreatorWithVerifiedConnect(fake.client, creator),
      });
      fake.services.clearTraffic();

      await adminReleaseSinglePayoutAction({ payoutId: scenario.payoutId });

      const { store } = fake.services.stripe;
      const account = scenario.creator.stripeAccountId;
      const invoice = [...store.invoices.values()].find(
        (record) => record.metadata.payout_id === scenario.payoutId,
      );
      if (!invoice) throw new Error("No self-billed invoice reached Stripe");
      const stabilizer = new Stabilizer();
      const document = {
        sentToTheConnectedAccount: stripeRequestLog(
          fake.services.requests().filter((r) => r.stripeAccount === account),
          stabilizer,
        ),
        storedInvoice: {
          ...invoice,
          lines: [...store.invoiceItems.values()].filter(
            (item) => item.invoice === invoice.id,
          ),
          taxRates: [...store.taxRates.values()].filter(
            (rate) => rate.account === account,
          ),
        },
      };

      await expectGolden(
        `self-billed-invoice-${name}.json`,
        stableJson(document, stabilizer),
      );
    });
  }
});

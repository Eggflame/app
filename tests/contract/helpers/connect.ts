import type Stripe from "stripe";
import { contractMetadata, stripe, track } from "./context";

const ACTIVE_TIMEOUT_MS = 100_000;

export async function createTransferableAccount() {
  const account = await stripe.accounts.create({
    type: "custom",
    country: "NL",
    default_currency: "eur",
    business_type: "individual",
    email: "contract-creator@example.com",
    capabilities: {
      card_payments: { requested: true },
      transfers: { requested: true },
    },
    tos_acceptance: {
      date: Math.floor(Date.now() / 1000),
      ip: "127.0.0.1",
    },
    business_profile: {
      mcc: "7311",
      url: "https://accessible.stripe.com",
    },
    individual: {
      first_name: "Contract",
      last_name: "Creator",
      email: "contract-creator@example.com",
      phone: "0000000000",
      dob: { day: 1, month: 1, year: 1901 },
      address: {
        line1: "address_full_match",
        city: "Amsterdam",
        postal_code: "1011AB",
        country: "NL",
      },
      id_number: "000000000",
    },
    external_account: {
      object: "bank_account",
      country: "NL",
      currency: "eur",
      account_number: "NL39RABO0300065264",
    },
    metadata: contractMetadata,
  });
  track("account", account.id, () => stripe.accounts.del(account.id));

  console.info(`connected account ${account.id}`);
  return waitForTransfers(account.id);
}

async function waitForTransfers(accountId: string): Promise<Stripe.Account> {
  const deadline = Date.now() + ACTIVE_TIMEOUT_MS;
  for (;;) {
    const account = await stripe.accounts.retrieve(accountId);
    if (account.capabilities?.transfers === "active") {
      return account;
    }
    if (Date.now() > deadline) {
      throw new Error(
        `Account ${accountId} transfers capability is "${account.capabilities?.transfers}". Requirements: ${JSON.stringify(account.requirements)}`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
}

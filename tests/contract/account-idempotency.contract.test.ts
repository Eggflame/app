import { describe, expect, it } from "vitest";
import { buildCreatorAccountCreateParams } from "@/features/creators/stripe-account-params";
import { contractMetadata, runId, stripe, track } from "./helpers/context";

const params = (email: string) => ({
  ...buildCreatorAccountCreateParams({
    country: "NL",
    email,
    organizationId: `contract-${runId}`,
    organizationName: "Contract Creator",
  }),
  metadata: contractMetadata,
});

describe("a v2 connected account create under an idempotency key", () => {
  it("returns the same account for the same key and parameters, and refuses the key with other parameters", async () => {
    const key = `contract-${runId}-account`;

    const first = await stripe.v2.core.accounts.create(
      params("contract-creator@example.com"),
      { idempotencyKey: key },
    );
    track("account", first.id, () => stripe.v2.core.accounts.close(first.id));
    console.info(`v2 account ${first.id}`);
    const replayed = await stripe.v2.core.accounts.create(
      params("contract-creator@example.com"),
      { idempotencyKey: key },
    );
    const changed = await stripe.v2.core.accounts
      .create(params("other-creator@example.com"), { idempotencyKey: key })
      .then(
        (account) => {
          track("account", account.id, () =>
            stripe.v2.core.accounts.close(account.id),
          );
          return account.id;
        },
        (error: unknown) => error,
      );

    expect(replayed.id).toBe(first.id);
    expect(changed).toBeInstanceOf(Error);
  });
});

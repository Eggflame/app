import { contractMetadata, stripe } from "./context";

export async function topUpAvailableBalance(amount: number, currency: string) {
  const charge = await stripe.charges.create({
    amount,
    currency,
    source: "tok_bypassPending",
    description: "Contract test balance top-up",
    metadata: contractMetadata,
  });
  console.info(`top-up ${charge.id} ${amount} ${currency} ${charge.status}`);
  return charge;
}

import { contractMetadata, stripe } from "./context";

export async function topUpAvailableBalance(amount: number, currency: string) {
  const intent = await stripe.paymentIntents.create({
    amount,
    currency,
    payment_method: "pm_card_bypassPending",
    automatic_payment_methods: { enabled: true, allow_redirects: "never" },
    confirm: true,
    description: "Contract test balance top-up",
    metadata: contractMetadata,
  });
  console.info(`top-up ${intent.id} ${amount} ${currency} ${intent.status}`);
  return intent;
}

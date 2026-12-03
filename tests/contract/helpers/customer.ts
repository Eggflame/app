import type Stripe from "stripe";
import { contractMetadata, stripe, track } from "./context";

export type CreateCustomerOptions = {
  name?: string;
  address?: Stripe.AddressParam;
  testClock?: string;
  taxId?: { type: Stripe.CustomerCreateParams.TaxIdDatum.Type; value: string };
};

export async function createCustomer(options: CreateCustomerOptions = {}) {
  const customer = await stripe.customers.create({
    name: options.name ?? "Contract Test Brand",
    email: "contract-test@example.com",
    address: options.address,
    test_clock: options.testClock,
    tax_id_data: options.taxId ? [options.taxId] : undefined,
    metadata: contractMetadata,
  });
  track("customer", customer.id, () => stripe.customers.del(customer.id));
  console.info(`customer ${customer.id}`);
  return customer;
}

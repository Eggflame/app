import { adminCreateBrandAction } from "@/features/brands/actions/admin-create-brand";
import { stripe } from "@/lib/stripe";
import { prisma } from "../../helpers/db";

type CreateBrandInput = Parameters<typeof adminCreateBrandAction>[0];

export const BRAND_INPUT = {
  name: "Acme Studios",
  ownerEmail: "owner@acme.test",
  ownerName: "Owner Person",
  billingEmail: "billing@acme.test",
  currency: "EUR",
  billingAddress: {
    line1: "1 Main St",
    city: "Amsterdam",
    postalCode: "1011AB",
    country: "NL",
  },
  paymentTerms: 30,
} satisfies CreateBrandInput;

/** Runs the create action and returns the organization id it redirected to, or the action result when it did not redirect. */
export async function createBrand(input: CreateBrandInput = BRAND_INPUT) {
  try {
    const result = await adminCreateBrandAction(input);
    return { organizationId: null, result };
  } catch (error) {
    const digest = (error as { digest?: string }).digest ?? "";
    const match = /;\/admin\/brands\/([0-9a-f]{24});/.exec(digest);
    if (!match) throw error;
    return { organizationId: match[1], result: undefined };
  }
}

export async function brandOf(organizationId: string) {
  return await prisma.brand.findUniqueOrThrow({ where: { organizationId } });
}

export async function stripeTaxIds(customerId: string) {
  const { data } = await stripe.customers.listTaxIds(customerId);
  return data.map(({ type, value }) => ({ type, value }));
}

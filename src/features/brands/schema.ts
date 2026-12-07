import { z } from "zod";
import { resolveTaxIdType } from "@/config/tax-id-types";
import { isEuTaxCountry } from "@/features/brands/eu-tax";
import { NAME_MAX_LENGTH, NAME_TOO_LONG_MESSAGE } from "@/lib/name-length";

export const currencySchema = z
  .string()
  .regex(/^[A-Z]{3}$/, "Currency must be a 3-letter ISO 4217 code");

export const addressSchema = z.object({
  line1: z.string().min(1, "Address line 1 is required"),
  line2: z.string().optional(),
  city: z.string().min(1, "City is required"),
  state: z.string().optional(),
  postalCode: z.string().min(1, "Postal code is required"),
  country: z.string().min(1, "Country is required"),
});

export function normalizeAddress(address: z.infer<typeof addressSchema>) {
  return {
    line1: address.line1,
    line2: address.line2?.trim() || null,
    city: address.city,
    state: address.state?.trim() || null,
    postalCode: address.postalCode,
    country: address.country,
  };
}

const billingFieldsShape = {
  billingEmail: z.email("Invalid email address"),
  billingAddress: addressSchema,
  taxId: z.string().trim(),
  taxIdType: z.string().optional(),
};

export function refuseUnsupportedTaxId(
  val: { billingAddress: { country: string }; taxId?: string },
  ctx: z.RefinementCtx,
) {
  if (val.taxId && !resolveTaxIdType(val.billingAddress.country)) {
    ctx.addIssue({
      code: "custom",
      path: ["taxId"],
      message: "Tax IDs are not supported for this country",
    });
  }
}

function requireEuTaxId(
  val: { billingAddress: { country: string }; taxId: string },
  ctx: z.RefinementCtx,
) {
  if (isEuTaxCountry(val.billingAddress.country) && !val.taxId) {
    ctx.addIssue({
      code: "custom",
      path: ["taxId"],
      message: "Tax ID is required for EU brands",
    });
  }
}

export const brandBillingInfoSchema = z
  .object(billingFieldsShape)
  .superRefine(requireEuTaxId)
  .superRefine(refuseUnsupportedTaxId);

export type BrandBillingInfoInput = z.infer<typeof brandBillingInfoSchema>;

export const adminBillingInfoSchema = z
  .object({
    organizationId: z.string(),
    ...billingFieldsShape,
    currency: currencySchema,
    paymentTerms: z
      .number()
      .int()
      .min(1, "Must be at least 1 day")
      .max(365, "Must be at most 365 days"),
  })
  .superRefine(requireEuTaxId)
  .superRefine(refuseUnsupportedTaxId);

// Slug is generated server-side from `name` with a collision suffix; admins
// don't pick it. Currency, billingEmail, and billingAddress are required so
// the brand is invoice-ready from creation (no half-stub records).
export const createBrandSchema = z
  .object({
    name: z
      .string()
      .min(2, "Name must be at least 2 characters")
      .max(NAME_MAX_LENGTH, NAME_TOO_LONG_MESSAGE),
    ownerEmail: z.email("Invalid contact email address"),
    ownerName: z.string().min(2, "Contact name must be at least 2 characters"),
    billingEmail: z.email("Invalid billing email address"),
    currency: currencySchema,
    billingAddress: addressSchema,
    taxId: z.string().trim().optional(),
    taxIdType: z.string().optional(),
    paymentTerms: z
      .number()
      .int()
      .min(1, "Must be at least 1 day")
      .max(365, "Must be at most 365 days"),
    internalNotes: z.string().max(50_000).optional(),
  })
  .superRefine(refuseUnsupportedTaxId);

export type CreateBrandInput = z.infer<typeof createBrandSchema>;

export const brandProfileSchema = z.object({
  organizationId: z.string(),
  name: z
    .string()
    .min(2, "Name must be at least 2 characters")
    .max(NAME_MAX_LENGTH, NAME_TOO_LONG_MESSAGE),
  slug: z.string().min(2, "Slug must be at least 2 characters"),
  website: z.url("Invalid URL").optional().or(z.literal("")),
});

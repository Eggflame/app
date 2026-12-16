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

export const INVOICE_RECIPIENTS_MAX = 10;

/**
 * The extra invoice recipients as stored: trimmed, lowercased, without
 * duplicates or blanks. Form text splits on new lines, commas and spaces.
 */
export function normalizeInvoiceRecipients(
  input: string | readonly string[],
): string[] {
  const parts = typeof input === "string" ? input.split(/[\s,;]+/) : input;
  const addresses = parts
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part.length > 0);
  return [...new Set(addresses)];
}

const recipientEmail = z.email();

export function refuseBadInvoiceRecipients(
  recipients: readonly string[],
  billingEmail: string,
  ctx: z.RefinementCtx,
) {
  const path = ["invoiceRecipients"];
  const invalid = recipients.filter(
    (recipient) => !recipientEmail.safeParse(recipient).success,
  );
  if (invalid.length > 0) {
    ctx.addIssue({
      code: "custom",
      path,
      message: `Not a valid email address: ${invalid.join(", ")}`,
    });
  }
  if (recipients.includes(billingEmail.trim().toLowerCase())) {
    ctx.addIssue({
      code: "custom",
      path,
      message:
        "Leave out the billing email. Stripe already sends every invoice to it.",
    });
  }
  if (recipients.length > INVOICE_RECIPIENTS_MAX) {
    ctx.addIssue({
      code: "custom",
      path,
      message: `Add at most ${INVOICE_RECIPIENTS_MAX} addresses.`,
    });
  }
}

const billingFieldsShape = {
  billingEmail: z.email("Invalid email address"),
  billingAddress: addressSchema,
  taxId: z.string().trim(),
  taxIdType: z.string().optional(),
  invoiceRecipients: z
    .array(z.string().max(320))
    .max(100)
    .transform(normalizeInvoiceRecipients)
    .optional(),
};

function refuseBadStoredRecipients(
  val: { billingEmail: string; invoiceRecipients?: string[] },
  ctx: z.RefinementCtx,
) {
  if (val.invoiceRecipients) {
    refuseBadInvoiceRecipients(val.invoiceRecipients, val.billingEmail, ctx);
  }
}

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
  .superRefine(refuseUnsupportedTaxId)
  .superRefine(refuseBadStoredRecipients);

/** The brand app billing form: the recipients are one text field. */
export const brandBillingFormSchema = z
  .object({ ...billingFieldsShape, invoiceRecipients: z.string() })
  .superRefine(requireEuTaxId)
  .superRefine(refuseUnsupportedTaxId)
  .superRefine((val, ctx) =>
    refuseBadInvoiceRecipients(
      normalizeInvoiceRecipients(val.invoiceRecipients),
      val.billingEmail,
      ctx,
    ),
  );

export type BrandBillingFormValues = z.infer<typeof brandBillingFormSchema>;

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
  .superRefine(refuseUnsupportedTaxId)
  .superRefine(refuseBadStoredRecipients);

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

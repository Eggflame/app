"use client";

import Link from "next/link";
import { FieldError } from "@/components/ui/field";
import { BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE } from "@/features/campaigns/stripe-customer-gate";

const [MESSAGE_BEFORE_LINK, MESSAGE_AFTER_LINK] =
  BRAND_WITHOUT_STRIPE_CUSTOMER_MESSAGE.split("brand's billing settings");

export function BrandStripeCustomerError({
  organizationId,
}: {
  organizationId: string;
}) {
  return (
    <FieldError>
      {MESSAGE_BEFORE_LINK}
      <Link
        href={`/admin/brands/${organizationId}`}
        className="underline underline-offset-2 hover:text-foreground"
      >
        brand&apos;s billing settings
      </Link>
      {MESSAGE_AFTER_LINK}
    </FieldError>
  );
}

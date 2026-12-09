"use client";

import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { CountryCombobox } from "@/components/ui/country-combobox";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { updateCountryAction } from "@/features/creator-app/actions/update-country";
import { countrySchema } from "@/features/creator-app/schema";
import { STRIPE_CONNECT_COUNTRY_OPTIONS } from "@/features/creators/stripe-supported-countries";
import { whenSucceeded } from "@/lib/when-succeeded";

export function CountryField({
  defaultValue,
  lockedByStripe,
}: {
  defaultValue: string | null;
  lockedByStripe: boolean;
}) {
  const [country, setCountry] = useState(defaultValue ?? "");
  const [saved, setSaved] = useState(defaultValue ?? "");
  const [error, setError] = useState<string>();
  const { executeAsync } = useAction(updateCountryAction, {
    onSuccess: ({ data }) => {
      if (data) setSaved(data.country);
    },
    onError: ({ error }) => {
      setCountry(saved);
      setError(error.serverError ?? "Could not save. Try again.");
    },
  });

  const change = (code: string) => {
    const parsed = countrySchema.safeParse({ country: code });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    setError(undefined);
    if (parsed.data.country === country) return;
    setCountry(parsed.data.country);
    void whenSucceeded(executeAsync(parsed.data), () =>
      toast.success("Country saved"),
    );
  };

  return (
    <Field data-invalid={Boolean(error)}>
      <FieldLabel>Country</FieldLabel>
      <CountryCombobox
        value={country}
        onChange={change}
        disabled={lockedByStripe}
        invalid={Boolean(error)}
        placeholder="Choose your country"
        items={STRIPE_CONNECT_COUNTRY_OPTIONS}
      />
      {lockedByStripe && (
        <FieldDescription>Set by your Stripe account.</FieldDescription>
      )}
      {error && <FieldError>{error}</FieldError>}
    </Field>
  );
}

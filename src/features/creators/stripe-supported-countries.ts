import { COUNTRIES, type CountryOption } from "@/config/countries";

// ISO-3166 alpha-2 codes (uppercase to match `world-countries` cca2) for
// countries where Stripe Connect supports the Accounts v2 API. Extend as
// Stripe adds support; sourced from Stripe's "Connect availability" reference.
export const STRIPE_CONNECT_COUNTRY_CODES = [
  "AE",
  "AT",
  "AU",
  "BE",
  "BG",
  "BR",
  "CA",
  "CH",
  "CY",
  "CZ",
  "DE",
  "DK",
  "EE",
  "ES",
  "FI",
  "FR",
  "GB",
  "GI",
  "GR",
  "HK",
  "HR",
  "HU",
  "IE",
  "IT",
  "JP",
  "LI",
  "LT",
  "LU",
  "LV",
  "MT",
  "MX",
  "MY",
  "NL",
  "NO",
  "NZ",
  "PL",
  "PT",
  "RO",
  "SE",
  "SG",
  "SI",
  "SK",
  "TH",
  "US",
] as const;

export type StripeConnectCountryCode =
  (typeof STRIPE_CONNECT_COUNTRY_CODES)[number];

const supportedSet = new Set<string>(STRIPE_CONNECT_COUNTRY_CODES);

export const STRIPE_CONNECT_COUNTRY_OPTIONS: CountryOption[] = COUNTRIES.filter(
  (c) => supportedSet.has(c.code),
);

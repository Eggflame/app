/**
 * EU member-state ISO-3166-1 alpha-2 country codes.
 * Source: https://european-union.europa.eu/principles-countries-history/eu-countries_en
 *
 * Used by self-billed creator invoice issuance to decide which VAT footer
 * applies (reverse-charge text for EU VAT-registered businesses; "Outside
 * scope of EU VAT" for non-EU). Pure module — pinned by unit tests.
 */
export const EU_COUNTRY_CODES: ReadonlySet<string> = new Set([
  "AT", // Austria
  "BE", // Belgium
  "BG", // Bulgaria
  "CY", // Cyprus
  "CZ", // Czech Republic
  "DE", // Germany
  "DK", // Denmark
  "EE", // Estonia
  "ES", // Spain
  "FI", // Finland
  "FR", // France
  "GR", // Greece
  "HR", // Croatia
  "HU", // Hungary
  "IE", // Ireland
  "IT", // Italy
  "LT", // Lithuania
  "LU", // Luxembourg
  "LV", // Latvia
  "MT", // Malta
  "NL", // Netherlands
  "PL", // Poland
  "PT", // Portugal
  "RO", // Romania
  "SE", // Sweden
  "SI", // Slovenia
  "SK", // Slovakia
]);

/**
 * Returns true when the given ISO-3166-1 alpha-2 country code is an EU
 * member state. Case-insensitive. Returns false for nullish/empty/invalid
 * input rather than throwing — callers treat "unknown country" as non-EU.
 */
export function isEuCountry(iso2: string | null | undefined): boolean {
  if (!iso2) return false;
  return EU_COUNTRY_CODES.has(iso2.trim().toUpperCase());
}

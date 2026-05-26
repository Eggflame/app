// Source: https://european-union.europa.eu/principles-countries-history/eu-countries_en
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

export function isEuCountry(iso2: string | null | undefined): boolean {
  if (!iso2) return false;
  return EU_COUNTRY_CODES.has(iso2.trim().toUpperCase());
}

import countries from "world-countries";

export interface CurrencyOption {
  code: string;
  symbol: string;
  name: string;
}

const seen = new Map<string, CurrencyOption>();

for (const country of countries) {
  for (const [code, info] of Object.entries(country.currencies)) {
    if (seen.has(code)) continue;
    seen.set(code, {
      code,
      symbol: info.symbol ?? code,
      name: info.name,
    });
  }
}

export const CURRENCIES: CurrencyOption[] = Array.from(seen.values()).sort(
  (a, b) => a.code.localeCompare(b.code),
);

const byCode = new Map(CURRENCIES.map((c) => [c.code, c] as const));

export function getCurrency(code: string): CurrencyOption | undefined {
  return byCode.get(code.toUpperCase());
}

export function getCurrencySymbol(code: string): string {
  return byCode.get(code.toUpperCase())?.symbol ?? code;
}

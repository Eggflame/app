import { Placeholder } from "@/components/shared/placeholder";
import { getCurrencySymbol } from "@/config/currencies";

function countryFlag(iso: string) {
  return String.fromCodePoint(
    ...iso
      .toUpperCase()
      .split("")
      .map((c) => 127397 + c.charCodeAt(0)),
  );
}

export function RegionCell({
  country,
  currency,
}: {
  country: string | null;
  currency: string;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 tabular-nums">
      {country ? (
        <>
          <span aria-hidden>{countryFlag(country)}</span>
          <span>{country.toUpperCase()}</span>
        </>
      ) : (
        <Placeholder tone="faint" />
      )}
      <span className="text-muted-foreground/60">·</span>
      <span className="text-muted-foreground">
        {getCurrencySymbol(currency)}
      </span>
    </span>
  );
}

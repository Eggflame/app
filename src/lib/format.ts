import { getCurrencySymbol } from "@/config/currencies";

interface FormatDateOptions extends Intl.DateTimeFormatOptions {
  locale?: string;
}

export function formatDate(
  date: Date | string | number | undefined,
  opts: FormatDateOptions = {},
) {
  if (!date) return "";

  const { locale, ...dateOpts } = opts;

  try {
    return new Intl.DateTimeFormat(locale, {
      month: dateOpts.month ?? "short",
      day: dateOpts.day ?? "numeric",
      year: dateOpts.year ?? "numeric",
      ...dateOpts,
    }).format(new Date(date));
  } catch (_err) {
    return "";
  }
}

export function formatDateTime(
  date: Date | string | number | undefined,
  opts: FormatDateOptions = {},
) {
  if (!date) return "";

  const { locale, ...dateOpts } = opts;

  try {
    return new Intl.DateTimeFormat(locale, {
      month: dateOpts.month ?? "short",
      day: dateOpts.day ?? "numeric",
      year: dateOpts.year ?? "numeric",
      hour: dateOpts.hour ?? "2-digit",
      minute: dateOpts.minute ?? "2-digit",
      ...dateOpts,
    }).format(new Date(date));
  } catch (_err) {
    return "";
  }
}

export function formatShortDateTime(
  date: Date | string | number | undefined,
  opts: FormatDateOptions = {},
) {
  if (!date) return "";

  const { locale, ...dateOpts } = opts;

  try {
    return new Intl.DateTimeFormat(locale, {
      month: dateOpts.month ?? "short",
      day: dateOpts.day ?? "numeric",
      hour: dateOpts.hour ?? "2-digit",
      minute: dateOpts.minute ?? "2-digit",
      hourCycle: dateOpts.hourCycle ?? "h23",
      ...dateOpts,
    }).format(new Date(date));
  } catch (_err) {
    return "";
  }
}

const currencyFormatterCache = new Map<string, Intl.NumberFormat>();

/**
 * Formats a cents amount as currency. Falls back to `<symbol> 12.50` if the
 * currency code is unknown to Intl. Major-unit callers should convert via
 * `toCents` (from `@/lib/money`) first — money is cents everywhere.
 */
export function formatCurrency(
  amountCents: number,
  currency = "EUR",
  locale?: string,
) {
  const code = currency.toUpperCase();
  const cacheKey = `${locale ?? ""}:${code}`;
  let formatter = currencyFormatterCache.get(cacheKey);
  if (!formatter) {
    try {
      formatter = new Intl.NumberFormat(locale, {
        style: "currency",
        currency: code,
      });
    } catch {
      // biome-ignore lint/plugin: existing case, see #884
      return `${getCurrencySymbol(code)} ${(amountCents / 100).toFixed(2)}`;
    }
    currencyFormatterCache.set(cacheKey, formatter);
  }
  // biome-ignore lint/plugin: existing case, see #884
  return formatter.format(amountCents / 100);
}

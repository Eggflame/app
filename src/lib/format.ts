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

export function formatCurrency(
  amountCents: number,
  currency = "EUR",
  locale?: string,
) {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(amountCents / 100);
}

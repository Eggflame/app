"use client";

import { Placeholder } from "@/components/shared/placeholder";
import { useClientLocale } from "@/hooks/use-client-locale";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export function formatDateCellText(
  date: Date | string | number | null | undefined,
  locale?: string,
  options?: Intl.DateTimeFormatOptions,
): string {
  return formatDate(date ?? undefined, { locale, ...options });
}

interface DateCellProps {
  date: Date | string | number | null | undefined;
  /** Explicit locale from a server page's `getLocale()`. Omit in client column files; it's resolved from the locale cookie. */
  locale?: string;
  options?: Intl.DateTimeFormatOptions;
  className?: string;
}

/** Muted, consistently-localized date cell shared by every table column. */
export function DateCell({ date, locale, options, className }: DateCellProps) {
  const resolvedLocale = useClientLocale(locale);
  const text = formatDateCellText(date, resolvedLocale, options);

  if (!text) {
    return <Placeholder tone="muted" className={className} />;
  }

  return <span className={cn("text-muted-foreground", className)}>{text}</span>;
}

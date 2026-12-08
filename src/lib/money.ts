/**
 * The money-unit boundary. Forms (MoneyInput) hold major units (e.g. 12.50);
 * the database stores Int cents. Cross the boundary only through these two
 * functions so a new money field can't silently skip the conversion.
 */
export const MAX_AMOUNT_CENTS = 99_999_999;

export const toCents = (major: number): number => Math.round(major * 100);
export const toMajor = (cents: number): number => cents / 100;


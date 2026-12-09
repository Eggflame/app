/**
 * The money-unit boundary. Forms (MoneyInput) hold major units (e.g. 12.50);
 * the database stores Int cents. Cross the boundary only through these two
 * functions so a new money field can't silently skip the conversion.
 */
declare const centsBrand: unique symbol;
declare const majorBrand: unique symbol;

/** An amount in integer cents, as the database stores it and Stripe takes it. */
export type Cents = number & { readonly [centsBrand]: true };

/** An amount in major units (e.g. 12.50), as a person types or reads it. */
export type Major = number & { readonly [majorBrand]: true };

export const MAX_AMOUNT_CENTS = 99_999_999 as Cents;

export const toCents = (
  major: number & { readonly [centsBrand]?: never },
): Cents => Math.round(major * 100) as Cents;
export const toMajor = (
  cents: number & { readonly [majorBrand]?: never },
): Major => (cents / 100) as Major;

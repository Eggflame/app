/**
 * The money-unit boundary. Forms (MoneyInput) hold major units (e.g. 12.50);
 * the database stores Int cents. Cross the boundary only through these two
 * functions so a new money field can't silently skip the conversion.
 */
declare const centsBrand: unique symbol;
declare const majorBrand: unique symbol;

export type Cents = number & { readonly [centsBrand]: true };

export type Major = number & { readonly [majorBrand]: true };

export const MAX_AMOUNT_CENTS = 99_999_999 as Cents;

export const toCents = (major: Major): Cents =>
  Math.round(major * 100) as Cents;
export const toMajor = (cents: Cents): Major => (cents / 100) as Major;

export const ZERO_MAJOR = 0 as Major;

/** Reads a form field that holds major units; an empty field counts as 0. */
export const formMajor = (value: Major | null | undefined): Major =>
  (Number(value) || 0) as Major;

/** Reads an amount a person typed, already checked to be digits and a dot. */
export const parseMajor = (text: string): Major =>
  (text === "" || text === "." ? 0 : Number(text)) as Major;

type Stored = number & {
  readonly [majorBrand]?: never;
  readonly [centsBrand]?: never;
};

/**
 * Marks an amount read from the database or from Stripe, which is already in
 * cents. Never use it on a computed or typed value: compute with the helpers
 * below, and convert a typed value with `toCents`.
 */
export function asCents(stored: Stored): Cents;
export function asCents(stored: Stored | null): Cents | null;
export function asCents(stored: Stored | undefined): Cents | undefined;
export function asCents(
  stored: Stored | null | undefined,
): Cents | null | undefined;
export function asCents(
  stored: Stored | null | undefined,
): Cents | null | undefined {
  return stored as Cents | null | undefined;
}

export const sumCents = (...amounts: Cents[]): Cents =>
  amounts.reduce((sum, amount) => sum + amount, 0) as Cents;

export const subtractCents = (from: Cents, amount: Cents): Cents =>
  (from - amount) as Cents;

/**
 * `amount * part / whole`, rounded down, without float error. Refuses a
 * negative amount or part and a whole of 0 or less, where BigInt division
 * would round toward zero instead.
 */
export const splitCents = (amount: Cents, part: Cents, whole: Cents): Cents => {
  if (amount < 0 || part < 0 || whole <= 0) {
    throw new RangeError("splitCents: amounts must not be negative");
  }
  return Number((BigInt(amount) * BigInt(part)) / BigInt(whole)) as Cents;
};

/**
 * `amount * part / whole`, rounded half up, for a percentage of an amount
 * such as VAT or a fee. Use `splitCents` where a share must round down.
 */
export const roundedShareCents = (
  amount: Cents,
  part: number,
  whole: number,
): Cents => Math.round((amount * part) / whole) as Cents;

/**
 * `(part / whole) * amount`, rounded half up. It divides first, so it can
 * differ from `roundedShareCents` by float error; keep each caller on the one
 * it used, so no amount changes.
 */
export const ratioShareCents = (
  amount: Cents,
  part: Cents,
  whole: Cents,
): Cents => Math.round((part / whole) * amount) as Cents;

/** `amount * rate`, rounded half up, for a currency conversion. */
export const convertCents = (amount: Cents, rate: number): Cents =>
  Math.round(amount * rate) as Cents;

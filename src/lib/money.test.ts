import { describe, expect, it } from "vitest";
import { major as asMajor, major } from "@/test/helpers";
import {
  asCents,
  MAX_AMOUNT_CENTS,
  parseMajor,
  roundedShareCents,
  splitCents,
  subtractCents,
  sumCents,
  toCents,
  toMajor,
} from "./money";

describe("toCents", () => {
  it("converts whole and simple decimal major units", () => {
    expect(toCents(major(0))).toBe(0);
    expect(toCents(major(1))).toBe(100);
    expect(toCents(major(12.5))).toBe(1250);
    expect(toCents(major(1234.56))).toBe(123456);
  });

  it("absorbs binary float artifacts from addition (0.1 + 0.2)", () => {
    expect(toCents(major(0.1 + 0.2))).toBe(30);
    expect(toCents(major(0.3))).toBe(30);
  });

  it("truncates sub-cent precision by rounding", () => {
    expect(toCents(major(12.344))).toBe(1234);
    expect(toCents(major(12.346))).toBe(1235);
  });

  it("rounds down when the float product lands just below the midpoint", () => {
    expect(toCents(major(1.005))).toBe(100);
  });

  it("rounds up when the float product is exactly the midpoint", () => {
    expect(toCents(major(12.345))).toBe(1235);
    expect(toCents(major(2.675))).toBe(268);
    expect(toCents(major(0.615))).toBe(62);
  });

  it("rounds exact midpoints toward +Infinity (Math.round), so it is asymmetric across zero", () => {
    expect(toCents(major(0.125))).toBe(13);
    expect(toCents(major(-0.125))).toBe(-12);
    expect(toCents(major(0.135))).toBe(14);
    expect(toCents(major(-0.135))).toBe(-13);
  });

  it("handles negative major units", () => {
    expect(toCents(major(-1))).toBe(-100);
    expect(toCents(major(-12.5))).toBe(-1250);
    expect(toCents(major(-12.345))).toBe(-1234);
    expect(toCents(major(12.345))).toBe(1235);
    expect(toCents(major(-1.005))).toBe(-100);
    expect(toCents(major(-(0.1 + 0.2)))).toBe(-30);
  });

  it("produces negative zero for -0 and for negative sub-half-cent values", () => {
    expect(Object.is(toCents(major(-0)), -0)).toBe(true);
    expect(Object.is(toCents(major(-0.004)), -0)).toBe(true);
    expect(Object.is(toCents(major(-0.005)), -0)).toBe(true);
    expect(toCents(major(-0.005)) === 0).toBe(true);
  });

  it("keeps positive zero positive", () => {
    expect(Object.is(toCents(major(0)), 0)).toBe(true);
    expect(Object.is(toCents(major(0.004)), 0)).toBe(true);
  });

  it("propagates non-finite inputs rather than throwing", () => {
    expect(toCents(major(Number.NaN))).toBeNaN();
    expect(toCents(major(Number.POSITIVE_INFINITY))).toBe(
      Number.POSITIVE_INFINITY,
    );
    expect(toCents(major(Number.NEGATIVE_INFINITY))).toBe(
      Number.NEGATIVE_INFINITY,
    );
  });
});

describe("toMajor", () => {
  it("divides cents by 100", () => {
    expect(toMajor(asCents(0))).toBe(0);
    expect(toMajor(asCents(1))).toBe(0.01);
    expect(toMajor(asCents(100))).toBe(1);
    expect(toMajor(asCents(123456))).toBe(1234.56);
  });

  it("keeps the largest allowed amount exact in major units", () => {
    expect(toMajor(MAX_AMOUNT_CENTS)).toBe(999999.99);
  });

  it("handles negative cents", () => {
    expect(toMajor(asCents(-1))).toBe(-0.01);
    expect(toMajor(asCents(-1250))).toBe(-12.5);
  });

  it("preserves negative zero", () => {
    expect(Object.is(toMajor(asCents(-0)), -0)).toBe(true);
    expect(Object.is(toMajor(asCents(0)), 0)).toBe(true);
  });

  it("does not round non-integer cent inputs", () => {
    expect(toMajor(asCents(1234.5))).toBe(12.345);
  });

  it("propagates non-finite inputs", () => {
    expect(toMajor(asCents(Number.NaN))).toBeNaN();
    expect(toMajor(asCents(Number.POSITIVE_INFINITY))).toBe(
      Number.POSITIVE_INFINITY,
    );
  });
});

describe("round-trips", () => {
  it.each([0, 1, 5, 99, 100, 1250, 123456, -1, -1250, -123456])(
    "toCents(toMajor(%i)) is the identity for integer cents",
    (cents) => {
      expect(toCents(toMajor(asCents(cents)))).toBe(cents);
    },
  );

  it.each([0, 0.01, 0.1, 1, 12.5, 12.34, 1234.56, -0.01, -12.5, -1234.56])(
    "toMajor(toCents(%f)) returns the original two-decimal major amount",
    (major) => {
      expect(toMajor(toCents(asMajor(major)))).toBe(major);
    },
  );

  it("loses the sub-cent tail on a round-trip through cents", () => {
    expect(toMajor(toCents(major(12.345)))).toBe(12.35);
    expect(toMajor(toCents(major(1.005)))).toBe(1);
    expect(toMajor(toCents(major(12.3449)))).toBe(12.34);
  });
});

describe("amount limit", () => {
  it("cents round-trip unchanged at the limit via toCents and toMajor", () => {
    expect(MAX_AMOUNT_CENTS).toBe(99_999_999);
    expect(toMajor(MAX_AMOUNT_CENTS)).toBe(999_999.99);
    expect(toCents(toMajor(MAX_AMOUNT_CENTS))).toBe(MAX_AMOUNT_CENTS);
  });
});

describe("asCents", () => {
  it("keeps the stored value as it is", () => {
    expect(asCents(12_345)).toBe(12_345);
    expect(Object.is(asCents(-0), -0)).toBe(true);
    expect(asCents(0.5)).toBe(0.5);
    expect(asCents(null)).toBeNull();
  });
});

describe("sumCents", () => {
  it("adds every amount, and is 0 for none", () => {
    expect(sumCents()).toBe(0);
    expect(sumCents(asCents(250))).toBe(250);
    expect(sumCents(asCents(250), asCents(1_000), asCents(-50))).toBe(1_200);
  });
});

describe("subtractCents", () => {
  it("takes the second amount from the first", () => {
    expect(subtractCents(asCents(1_000), asCents(250))).toBe(750);
    expect(subtractCents(asCents(250), asCents(1_000))).toBe(-750);
  });
});

describe("splitCents", () => {
  it("multiplies before it divides, and rounds down", () => {
    expect(splitCents(asCents(10), asCents(3), asCents(4))).toBe(7);
    expect(splitCents(asCents(1), asCents(1), asCents(3))).toBe(0);
    expect(splitCents(asCents(100), asCents(2), asCents(3))).toBe(66);
  });

  it("stays exact past the float limit", () => {
    expect(
      splitCents(asCents(9_007_199_254_740_991), asCents(3), asCents(3)),
    ).toBe(9_007_199_254_740_991);
  });

  it("accepts 0 for the amount and the part", () => {
    expect(splitCents(asCents(0), asCents(5), asCents(7))).toBe(0);
    expect(splitCents(asCents(5), asCents(0), asCents(7))).toBe(0);
  });

  it.each([
    [-1, 1, 3],
    [1, -1, 3],
    [1, 1, 0],
    [1, 1, -3],
  ])("refuses splitCents(%i, %i, %i)", (amount, part, whole) => {
    expect(() =>
      splitCents(asCents(amount), asCents(part), asCents(whole)),
    ).toThrow(new RangeError("splitCents: amounts must not be negative"));
  });
});

describe("roundedShareCents", () => {
  it("multiplies before it divides, and rounds half up", () => {
    expect(roundedShareCents(asCents(10), 3, 4)).toBe(8);
    expect(roundedShareCents(asCents(1), 1, 3)).toBe(0);
    expect(roundedShareCents(asCents(100), 2, 3)).toBe(67);
    expect(roundedShareCents(asCents(50), 21, 100)).toBe(11);
    expect(roundedShareCents(asCents(150), 1, 100)).toBe(2);
  });
});

describe("parseMajor", () => {
  it("reads typed text as major units, and empty text or a lone dot as 0", () => {
    expect(parseMajor("12.5")).toBe(12.5);
    expect(parseMajor("0.01")).toBe(0.01);
    expect(parseMajor("")).toBe(0);
    expect(parseMajor(".")).toBe(0);
  });
});

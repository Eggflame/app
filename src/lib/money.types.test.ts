import { expectTypeOf, it } from "vitest";
import {
  asCents,
  type Cents,
  convertCents,
  MAX_AMOUNT_CENTS,
  type Major,
  ratioShareCents,
  splitCents,
  subtractCents,
  sumCents,
  toCents,
  toMajor,
} from "./money";

it("a major-unit number cannot be passed where cents are expected", () => {
  expectTypeOf<number>().not.toExtend<Cents>();
  expectTypeOf<Major>().not.toExtend<Cents>();
  expectTypeOf(toMajor(asCents(1))).not.toExtend<Cents>();
  expectTypeOf(toCents(1)).toExtend<Cents>();
  expectTypeOf(MAX_AMOUNT_CENTS).toExtend<Cents>();
  expectTypeOf<Cents>().toExtend<number>();
});

it("a converted amount cannot be converted to the same unit again", () => {
  expectTypeOf<Cents>().not.toExtend<Parameters<typeof toCents>[0]>();
  expectTypeOf<Major>().not.toExtend<Parameters<typeof toMajor>[0]>();
  expectTypeOf<number>().toExtend<Parameters<typeof toCents>[0]>();
  expectTypeOf<number>().not.toExtend<Parameters<typeof toMajor>[0]>();
  expectTypeOf<Major>().toExtend<Parameters<typeof toCents>[0]>();
  expectTypeOf<Cents>().toExtend<Parameters<typeof toMajor>[0]>();
});

it("the cents helpers take and return only cents", () => {
  expectTypeOf(asCents(1)).toEqualTypeOf<Cents>();
  expectTypeOf(asCents(null)).toEqualTypeOf<Cents | null>();
  expectTypeOf(asCents(undefined)).toEqualTypeOf<Cents | undefined>();
  expectTypeOf<Major>().not.toExtend<Parameters<typeof asCents>[0]>();
  expectTypeOf(convertCents).returns.toEqualTypeOf<Cents>();
  expectTypeOf(ratioShareCents).returns.toEqualTypeOf<Cents>();
  expectTypeOf<number>().not.toExtend<Parameters<typeof convertCents>[0]>();
  expectTypeOf<Major>().not.toExtend<Parameters<typeof convertCents>[0]>();
  expectTypeOf<number>().not.toExtend<Parameters<typeof ratioShareCents>[0]>();
  expectTypeOf<number>().not.toExtend<Parameters<typeof ratioShareCents>[1]>();
  expectTypeOf<number>().not.toExtend<Parameters<typeof ratioShareCents>[2]>();
  expectTypeOf<Major>().not.toExtend<Parameters<typeof ratioShareCents>[0]>();
  expectTypeOf(sumCents()).toEqualTypeOf<Cents>();
  expectTypeOf(subtractCents).returns.toEqualTypeOf<Cents>();
  expectTypeOf(splitCents).returns.toEqualTypeOf<Cents>();
  expectTypeOf<number>().not.toExtend<Parameters<typeof sumCents>[0]>();
  expectTypeOf<Major>().not.toExtend<Parameters<typeof sumCents>[0]>();
  expectTypeOf<number>().not.toExtend<Parameters<typeof subtractCents>[1]>();
  expectTypeOf<Major>().not.toExtend<Parameters<typeof splitCents>[2]>();
});

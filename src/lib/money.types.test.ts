import { expectTypeOf, it } from "vitest";
import {
  type Cents,
  MAX_AMOUNT_CENTS,
  type Major,
  toCents,
  toMajor,
} from "./money";

it("a major-unit number cannot be passed where cents are expected", () => {
  expectTypeOf<number>().not.toExtend<Cents>();
  expectTypeOf<Major>().not.toExtend<Cents>();
  expectTypeOf(toMajor(1)).not.toExtend<Cents>();
  expectTypeOf(toCents(1)).toExtend<Cents>();
  expectTypeOf(MAX_AMOUNT_CENTS).toExtend<Cents>();
  expectTypeOf<Cents>().toExtend<number>();
});

it("a converted amount cannot be converted to the same unit again", () => {
  expectTypeOf<Cents>().not.toExtend<Parameters<typeof toCents>[0]>();
  expectTypeOf<Major>().not.toExtend<Parameters<typeof toMajor>[0]>();
  expectTypeOf<number>().toExtend<Parameters<typeof toCents>[0]>();
  expectTypeOf<number>().toExtend<Parameters<typeof toMajor>[0]>();
  expectTypeOf<Major>().toExtend<Parameters<typeof toCents>[0]>();
  expectTypeOf<Cents>().toExtend<Parameters<typeof toMajor>[0]>();
});

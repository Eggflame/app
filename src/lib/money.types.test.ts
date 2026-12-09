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

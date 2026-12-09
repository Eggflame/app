import type { ComponentProps } from "react";
import { expectTypeOf, it } from "vitest";
import { asCents, type Cents, type Major, toMajor } from "@/lib/money";
import type { MoneyInput } from "./money-input";

type Props = ComponentProps<typeof MoneyInput>;

it("a cents value cannot be shown or put in a form without toMajor", () => {
  expectTypeOf<Cents>().not.toExtend<Props["value"]>();
  expectTypeOf<number>().not.toExtend<Props["value"]>();
  expectTypeOf(toMajor(asCents(1))).toExtend<Props["value"]>();
  expectTypeOf<Parameters<Props["onChange"]>[0]>().toEqualTypeOf<Major>();
  expectTypeOf<Parameters<Props["onChange"]>[0]>().not.toExtend<Cents>();
});

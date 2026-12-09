import type { ComponentProps } from "react";
import { expectTypeOf, it } from "vitest";
import { asCents, type Cents, type Major, toMajor } from "@/lib/money";
import type { MoneyInput, MoneyInputController } from "./money-input";

type Props = ComponentProps<typeof MoneyInput>;

it("a cents value cannot be shown or put in a form without toMajor", () => {
  expectTypeOf<Cents>().not.toExtend<Props["value"]>();
  expectTypeOf<number>().not.toExtend<Props["value"]>();
  expectTypeOf(toMajor(asCents(1))).toExtend<Props["value"]>();
  expectTypeOf<Parameters<Props["onChange"]>[0]>().toEqualTypeOf<Major>();
  expectTypeOf<Parameters<Props["onChange"]>[0]>().not.toExtend<Cents>();
});

it("the money input controller only takes a field that holds major units", () => {
  type Form = {
    lineItems: { amount: Major; count: number }[];
    fee?: Major;
    feeCents: Cents;
  };
  type Name = ComponentProps<typeof MoneyInputController<Form>>["name"];
  expectTypeOf<"lineItems.0.amount">().toExtend<Name>();
  expectTypeOf<"fee">().toExtend<Name>();
  expectTypeOf<"lineItems.0.count">().not.toExtend<Name>();
  expectTypeOf<"feeCents">().not.toExtend<Name>();
});

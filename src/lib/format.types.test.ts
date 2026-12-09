import type { ComponentProps } from "react";
import { expectTypeOf, it } from "vitest";
import type {
  formatMoneyCellText,
  MoneyCell,
} from "@/components/shared/money-cell";
import type { formatCurrency } from "./format";
import type { convertBetweenCurrencies } from "./fx";
import type { estimateInCreatorCurrency } from "./fx-estimate";
import type { Cents, Major } from "./money";

it("the currency formatter refuses a major-unit amount", () => {
  expectTypeOf<Major>().not.toExtend<Parameters<typeof formatCurrency>[0]>();
  expectTypeOf<Major>().not.toExtend<
    Parameters<typeof formatMoneyCellText>[0]
  >();
  expectTypeOf<Major>().not.toExtend<
    ComponentProps<typeof MoneyCell>["amountCents"]
  >();
  expectTypeOf<Cents>().toExtend<Parameters<typeof formatCurrency>[0]>();
});

it("the FX helpers refuse a major-unit amount", () => {
  expectTypeOf<Major>().not.toExtend<
    Parameters<typeof estimateInCreatorCurrency>[0]
  >();
  expectTypeOf<Major>().not.toExtend<Parameters<typeof convertBetweenCurrencies>[0]>();
  expectTypeOf<Cents>().toExtend<Parameters<typeof convertBetweenCurrencies>[0]>();
});

import { expectTypeOf, it } from "vitest";
import type { formatMoneyCellText } from "@/components/shared/money-cell";
import type { formatCurrency } from "./format";
import type { Cents, Major } from "./money";

it("the currency formatter refuses a major-unit amount", () => {
  expectTypeOf<Major>().not.toExtend<Parameters<typeof formatCurrency>[0]>();
  expectTypeOf<Major>().not.toExtend<
    Parameters<typeof formatMoneyCellText>[0]
  >();
  expectTypeOf<Cents>().toExtend<Parameters<typeof formatCurrency>[0]>();
});

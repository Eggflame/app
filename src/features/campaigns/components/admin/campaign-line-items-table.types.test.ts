import { expectTypeOf, it } from "vitest";
import type { UpdateCampaignInput } from "@/features/campaigns/schema";
import type { Cents, Major } from "@/lib/money";
import type { LineItemsFormValues } from "./campaign-line-items-table";

it("the line items table only takes a form whose amounts are major units", () => {
  expectTypeOf<UpdateCampaignInput>().toExtend<LineItemsFormValues>();
  expectTypeOf<{
    lineItems: { amount: Major; creatorId: string }[];
    platformFeeAmount: Major;
  }>().toExtend<LineItemsFormValues>();
  expectTypeOf<{
    lineItems: { amount: Cents }[];
  }>().not.toExtend<LineItemsFormValues>();
  expectTypeOf<{
    lineItems: { amount: number }[];
  }>().not.toExtend<LineItemsFormValues>();
  expectTypeOf<{
    platformFeeAmount: Cents;
  }>().not.toExtend<LineItemsFormValues>();
});

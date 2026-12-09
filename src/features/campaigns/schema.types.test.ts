import { expectTypeOf, it } from "vitest";
import type { Cents, Major } from "@/lib/money";
import type { CreateCampaignInput, UpdateCampaignInput } from "./schema";

type CreateLine = NonNullable<CreateCampaignInput["lineItems"]>[number];
type UpdateLine = NonNullable<UpdateCampaignInput["lineItems"]>[number];

it("the campaign form amounts are major units", () => {
  expectTypeOf<CreateLine["amount"]>().toEqualTypeOf<Major>();
  expectTypeOf<UpdateLine["amount"]>().toEqualTypeOf<Major>();
  expectTypeOf<Cents>().not.toExtend<UpdateLine["amount"]>();
  expectTypeOf<number>().not.toExtend<UpdateLine["amount"]>();
  expectTypeOf<Cents>().not.toExtend<
    NonNullable<UpdateCampaignInput["platformFeeAmount"]>
  >();
  expectTypeOf<number>().not.toExtend<
    NonNullable<CreateCampaignInput["platformFeeAmount"]>
  >();
});

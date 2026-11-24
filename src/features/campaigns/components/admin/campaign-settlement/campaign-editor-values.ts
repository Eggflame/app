import { z } from "zod";
import {
  campaignDateSchema,
  refineCampaignPeriod,
  type UpdateCampaignInput,
} from "@/features/campaigns/schema";

export const campaignEditorSchema = z
  .object({
    brief: z.string(),
    internalNotes: z.string(),
    startDate: campaignDateSchema.or(z.literal("")),
    endDate: campaignDateSchema.or(z.literal("")),
  })
  .superRefine(refineCampaignPeriod);

export type CampaignEditorValues = z.infer<typeof campaignEditorSchema>;

function toNullable(markdown: string): string | null {
  const trimmed = markdown.trim();
  return trimmed === "" ? null : trimmed;
}

export function campaignEditorPayload(
  values: CampaignEditorValues,
  locked: boolean,
): UpdateCampaignInput {
  if (locked) return { internalNotes: toNullable(values.internalNotes) };
  return {
    brief: toNullable(values.brief),
    internalNotes: toNullable(values.internalNotes),
    startDate: values.startDate || null,
    endDate: values.endDate || null,
  };
}

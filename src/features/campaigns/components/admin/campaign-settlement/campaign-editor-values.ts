import { z } from "zod";
import {
  campaignDateSchema,
  type UpdateCampaignInput,
} from "@/features/campaigns/schema";

export const campaignEditorSchema = z.object({
  brief: z.string(),
  internalNotes: z.string(),
  targetDate: campaignDateSchema.or(z.literal("")),
});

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
    targetDate: values.targetDate || null,
  };
}

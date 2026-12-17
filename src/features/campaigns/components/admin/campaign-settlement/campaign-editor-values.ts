import { z } from "zod";
import {
  campaignDateSchema,
  campaignDestinationSchema,
  type UpdateCampaignInput,
} from "@/features/campaigns/schema";

export const campaignEditorSchema = z.object({
  brief: z.string(),
  internalNotes: z.string(),
  targetDate: campaignDateSchema.or(z.literal("")),
  destinationUrl: campaignDestinationSchema.or(z.literal("")),
});

export const CAMPAIGN_DESTINATION_HELP =
  "Every deliverable without a short link gets one to this URL. Links that exist keep theirs.";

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
    destinationUrl: values.destinationUrl || null,
  };
}

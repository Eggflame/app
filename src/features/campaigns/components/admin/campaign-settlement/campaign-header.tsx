"use client";

import { useOptimisticAction } from "next-safe-action/hooks";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { EntityHeader } from "@/components/shared/admin/shared/entity-header";
import { InlineEditPopover } from "@/components/shared/inline-edit-popover";
import { adminUpdateCampaignAction } from "@/features/campaigns/actions";

export function CampaignHeader({
  campaignId,
  brandId,
  name,
  status,
  canRename,
  fact,
  createdAt,
  actions,
}: {
  campaignId: string;
  brandId: string;
  name: string;
  status: string;
  canRename: boolean;
  fact: ReactNode;
  createdAt: string;
  actions?: ReactNode;
}) {
  const rename = useOptimisticAction(adminUpdateCampaignAction, {
    currentState: { name },
    updateFn: (state, input) => ({ name: input.data.name ?? state.name }),
    onSuccess: () => toast.success("Campaign renamed"),
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to rename campaign"),
  });
  const displayName = rename.optimisticState.name;

  return (
    <EntityHeader
      name={displayName}
      status={status}
      titleAction={
        canRename && (
          <InlineEditPopover
            title="Rename campaign"
            ariaLabel="Rename campaign"
            value={displayName}
            onSave={(nextName) =>
              rename.execute({
                id: campaignId,
                brandId,
                data: { name: nextName },
              })
            }
          />
        )
      }
      fact={fact}
      createdAt={createdAt}
      actions={actions}
    />
  );
}

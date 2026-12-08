"use client";

import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { SpinnerIcon, WarningIcon } from "@/components/icons";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { adminDeleteOrganizationAction } from "@/features/admins/actions";
import { whenSucceeded } from "@/lib/when-succeeded";

interface DeleteOrganizationSectionProps {
  organizationId: string;
  organizationName: string;
  type: "brand" | "creator";
  /** Reason deletion is blocked, or null when the organization is deletable. */
  blocker: string | null;
}

const DANGER_ZONE_BULLETS: Record<"brand" | "creator", string[]> = {
  brand: ["All draft campaigns", "Member access and invitations"],
  creator: ["Connected channels and content", "Member access and invitations"],
};

const DANGER_ZONE_DESCRIPTIONS: Record<"brand" | "creator", string> = {
  brand: "Campaigns, deliverables, members, and invitations.",
  creator: "Channels, members, and invitations.",
};

export function DeleteOrganizationSection({
  organizationId,
  organizationName,
  type,
  blocker,
}: DeleteOrganizationSectionProps) {
  const router = useRouter();
  const typeLabel = type === "brand" ? "Brand" : "Creator";

  const { executeAsync, isPending } = useAction(adminDeleteOrganizationAction, {
    onError: ({ error }) =>
      toast.error(error.serverError ?? `Failed to delete ${type}`),
  });

  return (
    <SectionShell
      title={`Delete this ${type}`}
      description={`Permanently remove this ${type} and all related data. This cannot be undone.`}
      action={
        blocker ? (
          <div className="flex items-center gap-3">
            <p
              id="delete-organization-blocker"
              className="text-right text-sm text-muted-foreground"
            >
              {blocker}
            </p>
            <Button
              variant="destructive"
              className="shrink-0 px-4"
              disabled
              aria-describedby="delete-organization-blocker"
            >
              Delete {type}
            </Button>
          </div>
        ) : (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="destructive"
                className="px-4"
                disabled={isPending}
              >
                {isPending ? (
                  <SpinnerIcon className="size-4 animate-spin" />
                ) : (
                  `Delete ${type}`
                )}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogMedia className="bg-destructive-tint text-destructive">
                  <WarningIcon />
                </AlertDialogMedia>
                <AlertDialogTitle>Delete this {type}?</AlertDialogTitle>
                <AlertDialogDescription>
                  This will permanently delete{" "}
                  <strong>{organizationName}</strong> and all associated data.{" "}
                  {DANGER_ZONE_DESCRIPTIONS[type]} This action cannot be undone.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  onClick={() =>
                    whenSucceeded(
                      executeAsync({ id: organizationId }),
                      (data) => {
                        toast.success(`${typeLabel} deleted`);
                        router.push(
                          data?.type === "brand"
                            ? "/admin/brands"
                            : "/admin/creators",
                        );
                      },
                    )
                  }
                >
                  Delete {type}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )
      }
    >
      <ul className="text-sm text-muted-foreground space-y-1 list-disc list-inside">
        {DANGER_ZONE_BULLETS[type].map((bullet) => (
          <li key={bullet}>{bullet}</li>
        ))}
      </ul>
    </SectionShell>
  );
}

"use client";

import { AlertTriangle, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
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
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { adminDeleteOrganizationAction } from "@/features/admins/actions";

interface DeleteOrganizationSectionProps {
  organizationId: string;
  organizationName: string;
  type: string;
  /** Reason deletion is blocked, or null when the organization is deletable. */
  blocker: string | null;
}

export function DeleteOrganizationSection({
  organizationId,
  organizationName,
  type,
  blocker,
}: DeleteOrganizationSectionProps) {
  const router = useRouter();

  const { execute, isPending } = useAction(adminDeleteOrganizationAction, {
    onSuccess: ({ data }) => {
      toast.success("Organization deleted");
      router.push(data?.type === "brand" ? "/admin/brands" : "/admin/creators");
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to delete organization"),
  });

  return (
    <SectionShell
      title="Delete this organization"
      description={`Permanently remove this ${type} and all related data. This cannot be undone.`}
      action={
        blocker ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <Button variant="destructive" className="px-4" disabled>
                  Delete organization
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>{blocker}</TooltipContent>
          </Tooltip>
        ) : (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="destructive"
                className="px-4"
                disabled={isPending}
              >
                {isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  "Delete organization"
                )}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogMedia className="bg-destructive/10 text-destructive">
                  <AlertTriangle />
                </AlertDialogMedia>
                <AlertDialogTitle>Delete this organization?</AlertDialogTitle>
                <AlertDialogDescription>
                  This will permanently delete{" "}
                  <strong>{organizationName}</strong> and all associated data.
                  Campaigns, members, invitations, channels, and deliverables.
                  This action cannot be undone.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  onClick={() => execute({ id: organizationId })}
                >
                  Delete organization
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )
      }
    >
      <ul className="text-sm text-muted-foreground space-y-1 list-disc list-inside">
        <li>All draft campaigns</li>
        <li>Member access and invitations</li>
        <li>Connected channels and content</li>
      </ul>
    </SectionShell>
  );
}

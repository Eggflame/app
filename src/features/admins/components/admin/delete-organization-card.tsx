"use client";

import { AlertTriangle, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { adminDeleteOrganizationAction } from "@/features/organizations/actions";

interface DeleteOrganizationCardProps {
  organizationId: string;
  organizationName: string;
  type: string;
}

export function DeleteOrganizationCard({
  organizationId,
  organizationName,
}: DeleteOrganizationCardProps) {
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
    <Card className="border-destructive/30 bg-destructive/[0.02] dark:bg-destructive/[0.04]">
      <CardHeader>
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-destructive" />
          <CardTitle>Danger Zone</CardTitle>
        </div>
        <CardDescription>
          Permanently delete this organization and all related data. This action
          cannot be undone.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-lg border border-destructive/20 bg-destructive/[0.03] dark:bg-destructive/[0.06] px-4 py-3">
          <p className="text-sm text-muted-foreground">
            This will permanently remove:
          </p>
          <ul className="mt-2 text-sm text-muted-foreground list-disc list-inside space-y-0.5">
            <li>All draft campaigns</li>
            <li>Member access and invitations</li>
            <li>Connected channels and content</li>
          </ul>
          <p className="mt-2 text-sm text-muted-foreground">
            You cannot delete an organization with active campaigns.
          </p>
        </div>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="destructive" disabled={isPending}>
              {isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                "Delete Organization"
              )}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete organization?</AlertDialogTitle>
              <AlertDialogDescription>
                This will permanently delete <strong>{organizationName}</strong>{" "}
                and all associated data including campaigns, members,
                invitations, channels, and deliverables. This action cannot be
                undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() => execute({ id: organizationId })}
              >
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </CardContent>
    </Card>
  );
}

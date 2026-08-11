"use client";

import { AlertTriangle, Trash2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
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
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { adminDeleteOrganizationAction } from "@/features/admins/actions";
import { cn } from "@/lib/utils";

export function AdminDeleteOrgCell({ id, name }: { id: string; name: string }) {
  const [deleteOpen, setDeleteOpen] = useState(false);

  const { execute: deleteOrg, isPending: isDeleting } = useAction(
    adminDeleteOrganizationAction,
    {
      onSuccess: () => toast.success("Organization deleted"),
      onError: ({ error }) => {
        toast.error(error.serverError ?? "Failed to delete organization");
      },
    },
  );

  return (
    <div
      className={cn(
        "flex gap-2 justify-end opacity-0 transition-opacity group-hover/row:opacity-100 focus-within:opacity-100",
        (deleteOpen || isDeleting) && "opacity-100",
      )}
    >
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive/10 text-destructive">
              <AlertTriangle />
            </AlertDialogMedia>
            <AlertDialogTitle>Delete this organization?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete <strong>{name}</strong> and all
              associated data. Campaigns, members, invitations, and channels.
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => deleteOrg({ id })}
            >
              Delete organization
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Delete organization"
        className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
        onClick={() => setDeleteOpen(true)}
        disabled={isDeleting}
      >
        <Trash2 />
      </Button>
    </div>
  );
}

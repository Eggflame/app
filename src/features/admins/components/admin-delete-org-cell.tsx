"use client";

import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { DeleteIcon, MoreIcon, WarningIcon } from "@/components/icons";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { adminDeleteOrganizationAction } from "@/features/admins/actions";
import { whenSucceeded } from "@/lib/when-succeeded";

export function AdminDeleteOrgCell({
  id,
  name,
  type,
  deleteBlocker,
}: {
  id: string;
  name: string;
  type: "brand" | "creator";
  deleteBlocker: string | null;
}) {
  const [deleteOpen, setDeleteOpen] = useState(false);
  const typeLabel = type === "brand" ? "Brand" : "Creator";

  const { executeAsync: deleteOrg, isPending: isDeleting } = useAction(
    adminDeleteOrganizationAction,
    {
      onError: ({ error }) => {
        toast.error(error.serverError ?? `Failed to delete ${type}`);
      },
    },
  );

  return (
    <div className="flex justify-end">
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive-tint text-destructive">
              <WarningIcon />
            </AlertDialogMedia>
            <AlertDialogTitle>Delete this {type}?</AlertDialogTitle>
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
              onClick={() =>
                whenSucceeded(deleteOrg({ id }), () =>
                  toast.success(`${typeLabel} deleted`),
                )
              }
            >
              Delete {type}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Actions for ${name}`}
            className="text-muted-foreground"
            disabled={isDeleting}
          >
            <MoreIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {deleteBlocker ? (
            <DropdownMenuItem variant="destructive" disabled>
              <DeleteIcon />
              <div className="flex flex-col">
                <span>Delete {type}</span>
                <span className="text-xs text-muted-foreground">
                  {deleteBlocker}
                </span>
              </div>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              variant="destructive"
              onSelect={(e) => {
                e.preventDefault();
                setDeleteOpen(true);
              }}
            >
              <DeleteIcon />
              Delete {type}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

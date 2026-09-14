"use client";

import { AlertTriangle, MoreVertical, Trash2 } from "lucide-react";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { adminDeleteOrganizationAction } from "@/features/admins/actions";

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

  const { execute: deleteOrg, isPending: isDeleting } = useAction(
    adminDeleteOrganizationAction,
    {
      onSuccess: () => toast.success(`${typeLabel} deleted`),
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
            <AlertDialogMedia className="bg-destructive/10 text-destructive">
              <AlertTriangle />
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
              onClick={() => deleteOrg({ id })}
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
            aria-label="Open menu"
            className="text-muted-foreground"
            disabled={isDeleting}
          >
            <MoreVertical />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {deleteBlocker ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <DropdownMenuItem variant="destructive" disabled>
                    <Trash2 />
                    Delete {type}
                  </DropdownMenuItem>
                </span>
              </TooltipTrigger>
              <TooltipContent>{deleteBlocker}</TooltipContent>
            </Tooltip>
          ) : (
            <DropdownMenuItem
              variant="destructive"
              onSelect={(e) => {
                e.preventDefault();
                setDeleteOpen(true);
              }}
            >
              <Trash2 />
              Delete {type}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

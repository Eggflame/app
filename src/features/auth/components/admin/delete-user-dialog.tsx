"use client";

import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { WarningIcon } from "@/components/icons";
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
import { adminDeleteUserAction } from "@/features/auth/actions";

interface DeleteUserDialogProps {
  user: { id: string; name: string | null; email: string } | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function DeleteUserDialog({
  user,
  open,
  onOpenChange,
}: DeleteUserDialogProps) {
  const { execute: deleteUser, isPending } = useAction(adminDeleteUserAction, {
    onSuccess: () => {
      toast.success("User deleted");
      onOpenChange(false);
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to delete user"),
  });

  if (!user) return null;

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogMedia className="bg-destructive-tint text-destructive">
            <WarningIcon />
          </AlertDialogMedia>
          <AlertDialogTitle>Delete this user?</AlertDialogTitle>
          <AlertDialogDescription>
            This will permanently delete{" "}
            <strong>{user.name || user.email}</strong> and all associated data.
            Sessions, memberships, and API keys. This action cannot be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={isPending}
            onClick={() => deleteUser({ userId: user.id })}
          >
            Delete user
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

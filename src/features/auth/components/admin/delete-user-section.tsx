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
import { adminDeleteUserAction } from "@/features/auth/actions";

interface DeleteUserSectionProps {
  userId: string;
  userName: string;
}

export function DeleteUserSection({ userId, userName }: DeleteUserSectionProps) {
  const router = useRouter();

  const { execute, isPending } = useAction(adminDeleteUserAction, {
    onSuccess: () => {
      toast.success("User deleted");
      router.push("/admin/users");
    },
    onError: ({ error }) =>
      toast.error(error.serverError ?? "Failed to delete user"),
  });

  return (
    <SectionShell
      title="Delete this user"
      description="Permanently remove this user and all their data. This cannot be undone."
      action={
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="destructive" className="px-4" disabled={isPending}>
              {isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                "Delete user"
              )}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogMedia className="bg-destructive/10 text-destructive">
                <AlertTriangle />
              </AlertDialogMedia>
              <AlertDialogTitle>Delete this user?</AlertDialogTitle>
              <AlertDialogDescription>
                This will permanently delete <strong>{userName}</strong> and all
                associated data — sessions, memberships, and API keys. This
                action cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                onClick={() => execute({ userId })}
              >
                Delete user
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      }
    >
      <ul className="text-sm text-muted-foreground space-y-1 list-disc list-inside">
        <li>All active sessions</li>
        <li>Organization memberships</li>
        <li>API keys</li>
      </ul>
    </SectionShell>
  );
}

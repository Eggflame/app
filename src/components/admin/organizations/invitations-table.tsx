"use client";

import { format } from "date-fns";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { adminCancelInvitationAction } from "@/actions/admin/invitations";
import { StatusBadge } from "@/components/admin/shared/status-badge";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface Invitation {
  id: string;
  email: string;
  role: string | null;
  status: string;
  expiresAt: Date | string;
  createdAt: Date | string;
  user: {
    id: string;
    name: string;
    email: string;
  };
}

interface InvitationsTableProps {
  invitations: Invitation[];
}

export function InvitationsTable({ invitations }: InvitationsTableProps) {
  const router = useRouter();

  const { execute, isPending } = useAction(adminCancelInvitationAction, {
    onSuccess: () => {
      toast.success("Invitation canceled");
      router.refresh();
    },
    onError: ({ error }) =>
      toast.error(error.serverError || "Failed to cancel invitation"),
  });

  return (
    <div className="overflow-hidden rounded-lg border">
      <Table>
        <TableHeader className="bg-muted">
          <TableRow>
            <TableHead>Email</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Invited By</TableHead>
            <TableHead>Created</TableHead>
            <TableHead>Expires</TableHead>
            <TableHead className="w-24 text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {invitations.map((invitation) => (
            <TableRow key={invitation.id}>
              <TableCell className="font-medium">
                {invitation.email}
              </TableCell>
              <TableCell>
                <StatusBadge status={invitation.role || "member"} />
              </TableCell>
              <TableCell>
                <StatusBadge status={invitation.status} />
              </TableCell>
              <TableCell className="text-muted-foreground text-sm">
                {invitation.user.name || invitation.user.email}
              </TableCell>
              <TableCell className="text-muted-foreground text-sm">
                {format(new Date(invitation.createdAt), "MMM d, yyyy")}
              </TableCell>
              <TableCell className="text-muted-foreground text-sm">
                {format(new Date(invitation.expiresAt), "MMM d, yyyy")}
              </TableCell>
              <TableCell className="text-right">
                {invitation.status === "pending" && (
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button
                        variant="outline"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        disabled={isPending}
                      >
                        Cancel
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent size="sm">
                      <AlertDialogHeader>
                        <AlertDialogTitle>
                          Cancel invitation?
                        </AlertDialogTitle>
                        <AlertDialogDescription>
                          The invitation to{" "}
                          <strong>{invitation.email}</strong> will be canceled.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Keep</AlertDialogCancel>
                        <AlertDialogAction
                          variant="destructive"
                          onClick={() =>
                            execute({ invitationId: invitation.id })
                          }
                        >
                          Cancel Invitation
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                )}
              </TableCell>
            </TableRow>
          ))}
          {invitations.length === 0 && (
            <TableRow>
              <TableCell
                colSpan={7}
                className="text-muted-foreground h-24 text-center"
              >
                No invitations.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

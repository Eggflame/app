"use client";

import { format } from "date-fns";
import { Mail, Trash2 } from "lucide-react";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { resendInvitationAction } from "@/features/auth/actions";
import { adminRemoveMemberAction } from "@/features/organizations/actions";

const ROLE_VARIANT: Record<string, "warning" | "outline"> = {
  owner: "warning",
};

interface Member {
  id: string;
  role: string;
  createdAt: Date | string;
  user: {
    id: string;
    name: string | null;
    email: string;
  };
}

interface MembersTableProps {
  members: Member[];
  organizationId: string;
}

export function MembersTable({ members, organizationId }: MembersTableProps) {
  const router = useRouter();

  const { execute: resendInvite, isPending: isResending } = useAction(
    resendInvitationAction,
    {
      onSuccess: () => toast.success("Invitation resent"),
      onError: () => toast.error("Failed to resend invitation"),
    },
  );

  const { execute: removeMember, isPending: isRemoving } = useAction(
    adminRemoveMemberAction,
    {
      onSuccess: () => {
        toast.success("Member removed");
        router.refresh();
      },
      onError: () => toast.error("Failed to remove member"),
    },
  );

  const disabled = isResending || isRemoving;

  return (
    <div className="overflow-hidden rounded-lg border">
      <Table>
        <TableHeader className="bg-muted">
          <TableRow>
            <TableHead>Member</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Joined</TableHead>
            <TableHead className="w-24 text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {members.map((member) => (
            <TableRow key={member.id}>
              <TableCell>
                <div>
                  <div className="font-medium">{member.user.name || "—"}</div>
                  <div className="text-muted-foreground text-xs">
                    {member.user.email}
                  </div>
                </div>
              </TableCell>
              <TableCell>
                <Badge variant={ROLE_VARIANT[member.role] ?? "outline"} className="capitalize">{member.role}</Badge>
              </TableCell>
              <TableCell className="text-muted-foreground text-sm">
                {format(new Date(member.createdAt), "MMM d, yyyy")}
              </TableCell>
              <TableCell className="text-right">
                <div className="flex items-center justify-end gap-1">
                  <AlertDialog>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <AlertDialogTrigger asChild>
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-7 w-7"
                            disabled={disabled}
                          >
                            <Mail className="h-3.5 w-3.5" />
                            <span className="sr-only">Resend invitation</span>
                          </Button>
                        </AlertDialogTrigger>
                      </TooltipTrigger>
                      <TooltipContent>Resend invitation</TooltipContent>
                    </Tooltip>
                    <AlertDialogContent size="sm">
                      <AlertDialogHeader>
                        <AlertDialogTitle>Resend invitation?</AlertDialogTitle>
                        <AlertDialogDescription>
                          A new sign-in OTP will be sent to{" "}
                          <strong>{member.user.email}</strong>.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          onClick={() =>
                            resendInvite({ email: member.user.email })
                          }
                        >
                          Send
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>

                  <AlertDialog>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <AlertDialogTrigger asChild>
                          <Button
                            variant="outline"
                            size="icon"
                            className="text-destructive hover:text-destructive h-7 w-7"
                            disabled={disabled}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span className="sr-only">Remove member</span>
                          </Button>
                        </AlertDialogTrigger>
                      </TooltipTrigger>
                      <TooltipContent>Remove member</TooltipContent>
                    </Tooltip>
                    <AlertDialogContent size="sm">
                      <AlertDialogHeader>
                        <AlertDialogTitle>Remove member?</AlertDialogTitle>
                        <AlertDialogDescription>
                          <strong>
                            {member.user.name || member.user.email}
                          </strong>{" "}
                          will be removed from this organization. This action
                          cannot be undone.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          variant="destructive"
                          onClick={() =>
                            removeMember({
                              organizationId,
                              memberId: member.id,
                            })
                          }
                        >
                          Remove
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </TableCell>
            </TableRow>
          ))}
          {members.length === 0 && (
            <TableRow>
              <TableCell
                colSpan={4}
                className="text-muted-foreground h-24 text-center"
              >
                No members yet.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

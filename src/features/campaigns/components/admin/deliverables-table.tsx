"use client";

import { format } from "date-fns";
import { ClipboardList, Trash2 } from "lucide-react";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/admin/shared/empty-state";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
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
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { adminDeleteDeliverableAction } from "@/features/campaigns/actions";
import type { Channel, Organization } from "@/generated/prisma/client";

const STATUS_VARIANT: Record<string, "default" | "outline" | "secondary" | "info" | "success" | "warning"> = {
  pending: "outline",
  draft: "secondary",
  submitted: "info",
  revision: "warning",
  approved: "success",
  published: "success",
};

interface Deliverable {
  id: string;
  title: string;
  description: string | null;
  status: string;
  dueDate: Date | string | null;
  amount: number | null;
  creatorId: string;
  creator: Organization | null;
  channel: Channel | null;
  createdAt: Date | string;
}

interface DeliverablesTableProps {
  deliverables: Deliverable[];
}

export function DeliverablesTable({ deliverables }: DeliverablesTableProps) {
  if (deliverables.length === 0) {
    return (
      <EmptyState
        icon={ClipboardList}
        message="No deliverables yet. Add one to get started."
      />
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border">
      <Table>
        <TableHeader className="bg-muted">
          <TableRow>
            <TableHead>Title</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Creator</TableHead>
            <TableHead>Channel</TableHead>
            <TableHead>Due Date</TableHead>
            <TableHead>Amount</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {deliverables.map((deliverable) => (
            <TableRow key={deliverable.id}>
              <TableCell className="font-medium">
                {deliverable.title}
              </TableCell>
              <TableCell>
                <Badge
                  variant={STATUS_VARIANT[deliverable.status] ?? "outline"}
                  className="capitalize"
                >
                  {deliverable.status}
                </Badge>
              </TableCell>
              <TableCell className="text-muted-foreground">
                {deliverable.creator?.name || "—"}
              </TableCell>
              <TableCell className="text-muted-foreground capitalize">
                {deliverable.channel?.platform || "—"}
              </TableCell>
              <TableCell className="text-muted-foreground">
                {deliverable.dueDate
                  ? format(new Date(deliverable.dueDate), "MMM d, yyyy")
                  : "—"}
              </TableCell>
              <TableCell className="text-muted-foreground">
                {deliverable.amount != null
                  ? `€${deliverable.amount.toLocaleString()}`
                  : "—"}
              </TableCell>
              <TableCell className="text-right">
                <DeleteDeliverableButton
                  deliverableId={deliverable.id}
                  creatorId={deliverable.creatorId}
                  title={deliverable.title}
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function DeleteDeliverableButton({
  deliverableId,
  creatorId,
  title,
}: {
  deliverableId: string;
  creatorId: string;
  title: string;
}) {
  const [open, setOpen] = useState(false);

  const { execute, isPending } = useAction(adminDeleteDeliverableAction, {
    onSuccess: () => {
      toast.success("Deliverable deleted");
    },
    onError: () => {
      toast.error("Failed to delete deliverable");
    },
  });

  return (
    <>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete deliverable?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete <strong>{title}</strong>. This action
              cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => execute({ id: deliverableId, creatorId })}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <TooltipProvider delayDuration={0}>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="destructive"
              size="icon-sm"
              onClick={() => setOpen(true)}
              disabled={isPending}
            >
              <Trash2 />
              <span className="sr-only">Delete</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Delete</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </>
  );
}

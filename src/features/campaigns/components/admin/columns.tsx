"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { AlertTriangle, Text, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useAction } from "next-safe-action/hooks";
import { useState } from "react";
import { toast } from "sonner";
import { RowLink } from "@/components/data-table/data-table";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { StatusBadge } from "@/components/shared/status-badge";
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
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { adminDeleteCampaignAction } from "@/features/campaigns/actions";
import type { Campaign } from "@/generated/prisma/client";

export type CampaignWithRelations = Campaign & {
  brand: { organization: { name: string } } | null;
};

export const columns: ColumnDef<CampaignWithRelations>[] = [
  {
    id: "name",
    accessorKey: "name",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Name" />
    ),
    cell: ({ row }) => (
      <RowLink className="font-medium">{row.original.name}</RowLink>
    ),
    meta: {
      label: "Name",
      placeholder: "Search campaigns...",
      variant: "text",
      icon: Text,
    },
    enableColumnFilter: true,
  },
  {
    id: "status",
    accessorKey: "status",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Status" />
    ),
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
    meta: {
      label: "Status",
      variant: "select",
      options: [
        { label: "Draft", value: "draft" },
        { label: "Active", value: "active" },
        { label: "Completed", value: "completed" },
      ],
    },
    enableColumnFilter: true,
  },
  {
    id: "brand",
    accessorFn: (row) => row.brand?.organization.name,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Brand" />
    ),
    cell: ({ row }) => (
      <div className="text-muted-foreground">
        {row.original.brand?.organization.name}
      </div>
    ),
    meta: {
      label: "Brand",
    },
  },
  {
    id: "actions",
    cell: ({ row }) => <CellAction row={row} />,
    enableSorting: false,
    enableHiding: false,
  },
];

function CellAction({ row }: { row: { original: CampaignWithRelations } }) {
  const router = useRouter();
  const [deleteOpen, setDeleteOpen] = useState(false);

  const { execute, isPending } = useAction(adminDeleteCampaignAction, {
    onSuccess: () => {
      toast.success("Campaign deleted successfully");
      router.refresh();
    },
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Failed to delete campaign");
    },
  });

  return (
    <div className="flex justify-end">
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia className="bg-destructive/10 text-destructive">
              <AlertTriangle />
            </AlertDialogMedia>
            <AlertDialogTitle>Delete this campaign?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete <strong>{row.original.name}</strong>.
              This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() =>
                execute({
                  id: row.original.id,
                  organizationId: row.original.brandId,
                })
              }
            >
              Delete campaign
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
              onClick={() => setDeleteOpen(true)}
              disabled={isPending}
            >
              <Trash2 />
              <span className="sr-only">Delete</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Delete</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </div>
  );
}

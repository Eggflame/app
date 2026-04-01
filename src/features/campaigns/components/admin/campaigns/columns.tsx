"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { format } from "date-fns";
import { MoreHorizontal, Text } from "lucide-react";
import Link from "next/link";
import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { DataTableColumnHeader } from "@/components/data-table/data-table-column-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { adminDeleteCampaignAction } from "@/features/campaigns/actions";
import type { Campaign, Organization } from "@/generated/prisma/client";

export type CampaignWithRelations = Campaign & {
  brand: Organization | null;
  creator: Organization | null;
};

export const columns: ColumnDef<CampaignWithRelations>[] = [
  {
    id: "select",
    header: ({ table }) => (
      <div>
        <Checkbox
          checked={
            table.getIsAllPageRowsSelected() ||
            (table.getIsSomePageRowsSelected() && "indeterminate")
          }
          onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
          aria-label="Select all"
        />
      </div>
    ),
    cell: ({ row }) => (
      <div>
        <Checkbox
          checked={row.getIsSelected()}
          onCheckedChange={(value) => row.toggleSelected(!!value)}
          aria-label="Select row"
        />
      </div>
    ),
    enableSorting: false,
    enableHiding: false,
    size: 32,
  },
  {
    id: "name",
    accessorKey: "name",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Name" />
    ),
    cell: ({ row }) => <div className="font-medium">{row.original.name}</div>,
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
    cell: ({ row }) => (
      <Badge variant="outline" className="capitalize">
        {row.original.status}
      </Badge>
    ),
    meta: {
      label: "Status",
      variant: "select",
      options: [
        { label: "Draft", value: "draft" },
        { label: "Confirmed", value: "confirmed" },
        { label: "Active", value: "active" },
        { label: "Completed", value: "completed" },
      ],
    },
    enableColumnFilter: true,
  },
  {
    id: "brand",
    accessorFn: (row) => row.brand?.name,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Brand" />
    ),
    cell: ({ row }) => <div>{row.original.brand?.name}</div>,
    meta: {
      label: "Brand",
    },
  },
  {
    id: "creator",
    accessorFn: (row) => row.creator?.name,
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Creator" />
    ),
    cell: ({ row }) => <div>{row.original.creator?.name || "-"}</div>,
    meta: {
      label: "Creator",
    },
  },
  {
    id: "startDate",
    accessorKey: "startDate",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="Start Date" />
    ),
    cell: ({ row }) => {
      if (!row.original.startDate) return "-";
      return <div>{format(new Date(row.original.startDate), "PPP")}</div>;
    },
    meta: {
      label: "Start Date",
    },
  },
  {
    id: "endDate",
    accessorKey: "endDate",
    header: ({ column }) => (
      <DataTableColumnHeader column={column} label="End Date" />
    ),
    cell: ({ row }) => {
      if (!row.original.endDate) return "-";
      return <div>{format(new Date(row.original.endDate), "PPP")}</div>;
    },
    meta: {
      label: "End Date",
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
  const { execute, status } = useAction(adminDeleteCampaignAction, {
    onSuccess: () => {
      toast.success("Campaign deleted successfully");
    },
    onError: () => {
      toast.error("Failed to delete campaign");
    },
  });

  const handleDelete = () => {
    execute({ id: row.original.id, organizationId: row.original.brandId });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-8 w-8 p-0">
          <span className="sr-only">Open menu</span>
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem asChild>
          <Link href={`/admin/campaigns/${row.original.id}`}>Edit</Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="text-destructive focus:text-destructive"
          onClick={handleDelete}
          disabled={status === "executing"}
        >
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

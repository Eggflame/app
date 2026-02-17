"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { format } from "date-fns";
import { MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { useAction } from "next-safe-action/hooks";
import { useQueryState } from "nuqs";
import { toast } from "sonner";
import { z } from "zod";
import { adminDeleteCampaignAction } from "@/actions/admin/campaigns";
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

// Define the schema based on the Campaign model + expanded relation
export const schema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.enum(["draft", "active", "completed"]),
  startDate: z.date().nullable().optional(),
  endDate: z.date().nullable().optional(),
  brandId: z.string(),
  creatorId: z.string().nullable(),
  brand: z
    .object({
      name: z.string(),
    })
    .optional(),
  creator: z
    .object({
      name: z.string(),
    })
    .nullable()
    .optional(),
});

export type Campaign = z.infer<typeof schema>;

export const columns: ColumnDef<Campaign>[] = [
  {
    id: "select",
    header: ({ table }) => (
      <Checkbox
        checked={
          table.getIsAllPageRowsSelected() ||
          (table.getIsSomePageRowsSelected() && "indeterminate")
        }
        onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
        aria-label="Select all"
      />
    ),
    cell: ({ row }) => (
      <Checkbox
        checked={row.getIsSelected()}
        onCheckedChange={(value) => row.toggleSelected(!!value)}
        aria-label="Select row"
      />
    ),
    enableSorting: false,
    enableHiding: false,
  },
  {
    accessorKey: "name",
    header: "Name",
    cell: ({ row }) => <div className="font-medium">{row.original.name}</div>,
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => (
      <Badge variant="outline" className="capitalize">
        {row.original.status}
      </Badge>
    ),
  },
  {
    accessorKey: "brand",
    header: "Brand",
    cell: ({ row }) => <div>{row.original.brand?.name}</div>,
  },
  {
    accessorKey: "creator",
    header: "Creator",
    cell: ({ row }) => <div>{row.original.creator?.name || "-"}</div>,
  },
  {
    accessorKey: "startDate",
    header: "Start Date",
    cell: ({ row }) => {
      if (!row.original.startDate) return "-";
      return <div>{format(new Date(row.original.startDate), "PPP")}</div>;
    },
  },
  {
    accessorKey: "endDate",
    header: "End Date",
    cell: ({ row }) => {
      if (!row.original.endDate) return "-";
      return <div>{format(new Date(row.original.endDate), "PPP")}</div>;
    },
  },
  {
    id: "actions",
    cell: ({ row }) => <CellAction row={row} />,
  },
];

function CellAction({ row }: { row: { original: Campaign } }) {
  const [organizationId] = useQueryState("organizationId");

  const { execute, status } = useAction(adminDeleteCampaignAction, {
    onSuccess: () => {
      toast.success("Campaign deleted successfully");
    },
    onError: ({ error }) => {
      toast.error(error.serverError || "Failed to delete campaign");
    },
  });

  const handleDelete = () => {
    if (!organizationId) {
      toast.error("Organization context missing");
      return;
    }
    execute({ id: row.original.id, organizationId });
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

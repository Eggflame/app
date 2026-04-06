"use client";

import { format } from "date-fns";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface Membership {
  id: string;
  role: string;
  createdAt: Date | string;
  organization: {
    id: string;
    name: string;
    type: string;
  };
}

interface UserOrgsTableProps {
  memberships: Membership[];
}

export function UserOrgsTable({ memberships }: UserOrgsTableProps) {
  return (
    <div className="overflow-hidden rounded-lg border">
      <Table>
        <TableHeader className="bg-muted">
          <TableRow>
            <TableHead>Organization</TableHead>
            <TableHead>Type</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Joined</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {memberships.map((membership) => {
            const basePath =
              membership.organization.type === "brand"
                ? "/admin/brands"
                : "/admin/creators";
            return (
              <TableRow key={membership.id}>
                <TableCell>
                  <Link
                    href={`${basePath}/${membership.organization.id}`}
                    className="font-medium hover:underline"
                  >
                    {membership.organization.name}
                  </Link>
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className="capitalize px-1.5">
                    {membership.organization.type}
                  </Badge>
                </TableCell>
                <TableCell>
                  <Badge variant="outline" className="capitalize px-1.5">
                    {membership.role}
                  </Badge>
                </TableCell>
                <TableCell className="text-muted-foreground text-sm">
                  {format(new Date(membership.createdAt), "MMM d, yyyy")}
                </TableCell>
              </TableRow>
            );
          })}
          {memberships.length === 0 && (
            <TableRow>
              <TableCell
                colSpan={4}
                className="text-muted-foreground h-24 text-center"
              >
                No organizations.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}

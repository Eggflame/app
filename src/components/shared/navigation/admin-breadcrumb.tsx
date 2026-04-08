"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment } from "react";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Skeleton } from "@/components/ui/skeleton";
import { useBreadcrumbOverrides } from "./breadcrumb-context";

const SEGMENT_LABELS: Record<string, string> = {
  admin: "Home",
  brands: "Brands",
  creators: "Creators",
  users: "Users",
  campaigns: "Campaigns",
  invoices: "Invoices",
  payouts: "Payouts",
  settings: "Settings",
};

function isIdSegment(segment: string) {
  return !SEGMENT_LABELS[segment] && segment.length > 8;
}

export function AdminBreadcrumb() {
  const pathname = usePathname();
  const { overrides } = useBreadcrumbOverrides();

  const segments = pathname.split("/").filter(Boolean);

  // Don't show breadcrumb on the admin home page
  if (segments.length <= 1) return null;

  // Build crumbs: skip "admin" as root, start from the section
  const crumbs = segments.slice(1).map((segment, index) => {
    const path = `/${segments.slice(0, index + 2).join("/")}`;
    const label = overrides[segment] || SEGMENT_LABELS[segment];
    const loading = !label && isIdSegment(segment);
    const displayLabel =
      label || segment.charAt(0).toUpperCase() + segment.slice(1);
    return { displayLabel, loading, path };
  });

  return (
    <Breadcrumb>
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink asChild>
            <Link href="/admin">Home</Link>
          </BreadcrumbLink>
        </BreadcrumbItem>
        {crumbs.map((crumb, index) => (
          <Fragment key={crumb.path}>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              {index === crumbs.length - 1 ? (
                <BreadcrumbPage>
                  {crumb.loading ? (
                    <Skeleton className="h-4 w-24" />
                  ) : (
                    crumb.displayLabel
                  )}
                </BreadcrumbPage>
              ) : (
                <BreadcrumbLink asChild>
                  <Link href={crumb.path}>
                    {crumb.loading ? (
                      <Skeleton className="h-4 w-24" />
                    ) : (
                      crumb.displayLabel
                    )}
                  </Link>
                </BreadcrumbLink>
              )}
            </BreadcrumbItem>
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

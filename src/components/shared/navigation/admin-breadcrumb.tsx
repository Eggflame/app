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

const NON_LINKABLE_SEGMENTS = new Set(["deliverables"]);

const SEGMENT_LABELS: Record<string, string> = {
  admin: "Home",
  brands: "Brands",
  creators: "Creators",
  users: "Users",
  campaigns: "Campaigns",
  deliverables: "Deliverables",
  invoices: "Invoices",
  payouts: "Payouts",
  settings: "Settings",
  notifications: "Notifications",
};

function isIdSegment(segment: string) {
  return !SEGMENT_LABELS[segment] && segment.length > 8;
}

export function AdminBreadcrumb() {
  const pathname = usePathname();
  const { overrides } = useBreadcrumbOverrides();

  const segments = pathname.split("/").filter(Boolean);

  if (segments.length <= 1) return null;

  const crumbs = segments.slice(1).map((segment, index) => {
    const path = `/${segments.slice(0, index + 2).join("/")}`;
    const label = overrides[segment] || SEGMENT_LABELS[segment];
    const loading = !label && isIdSegment(segment);
    const displayLabel =
      label || segment.charAt(0).toUpperCase() + segment.slice(1);
    const linkable = !NON_LINKABLE_SEGMENTS.has(segment);
    return { displayLabel, loading, path, linkable };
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
              ) : crumb.linkable ? (
                <BreadcrumbLink asChild>
                  <Link href={crumb.path}>
                    {crumb.loading ? (
                      <Skeleton className="h-4 w-24" />
                    ) : (
                      crumb.displayLabel
                    )}
                  </Link>
                </BreadcrumbLink>
              ) : (
                <span>{crumb.displayLabel}</span>
              )}
            </BreadcrumbItem>
          </Fragment>
        ))}
      </BreadcrumbList>
    </Breadcrumb>
  );
}

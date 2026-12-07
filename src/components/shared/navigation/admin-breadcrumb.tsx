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

// Segments whose route only redirects (no real page), so they never get a crumb.
const SKIPPED_SEGMENTS = new Set(["deliverables", "settings"]);

const SEGMENT_LABELS: Record<string, string> = {
  admin: "Home",
  brands: "Brands",
  creators: "Creators",
  users: "Users",
  campaigns: "Campaigns",
  invoices: "Invoices",
  payouts: "Payouts",
  settings: "Settings",
  account: "Account",
  "legal-entity": "Legal entity",
  members: "Members",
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

  const crumbs = segments
    .slice(1)
    .map((segment, index) => {
      const path = `/${segments.slice(0, index + 2).join("/")}`;
      const label = overrides[segment] || SEGMENT_LABELS[segment];
      const loading = !label && isIdSegment(segment);
      const displayLabel =
        label || segment.charAt(0).toUpperCase() + segment.slice(1);
      const named = Boolean(loading || overrides[segment]);
      return { segment, displayLabel, loading, named, path };
    })
    .filter((crumb) => !SKIPPED_SEGMENTS.has(crumb.segment));

  return (
    <Breadcrumb className="mb-4">
      <BreadcrumbList>
        <BreadcrumbItem>
          <BreadcrumbLink asChild>
            <Link href="/admin">Home</Link>
          </BreadcrumbLink>
        </BreadcrumbItem>
        {crumbs.map((crumb, index) => (
          <Fragment key={crumb.path}>
            <BreadcrumbSeparator />
            <BreadcrumbItem
              className={crumb.named ? "max-w-fit flex-1" : undefined}
            >
              {index === crumbs.length - 1 ? (
                <BreadcrumbPage
                  title={crumb.loading ? undefined : crumb.displayLabel}
                >
                  {crumb.loading ? (
                    <Skeleton className="h-4 w-24" />
                  ) : (
                    crumb.displayLabel
                  )}
                </BreadcrumbPage>
              ) : (
                <BreadcrumbLink asChild>
                  <Link
                    href={crumb.path}
                    title={crumb.loading ? undefined : crumb.displayLabel}
                  >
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

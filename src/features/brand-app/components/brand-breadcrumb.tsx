"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment } from "react";
import { useBreadcrumbOverrides } from "@/components/shared/navigation/breadcrumb-context";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Skeleton } from "@/components/ui/skeleton";

const SEGMENT_LABELS: Record<string, string> = {
  brand: "Home",
  campaigns: "Campaigns",
  invoices: "Invoices",
  settings: "Settings",
};

function isIdSegment(segment: string) {
  return !SEGMENT_LABELS[segment] && segment.length > 8;
}

export function BrandBreadcrumb({
  campaignNames,
}: {
  campaignNames: Record<string, string>;
}) {
  const pathname = usePathname();
  const { overrides } = useBreadcrumbOverrides();

  const segments = pathname.split("/").filter(Boolean);

  if (segments.length <= 1) {
    return (
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbPage>Home</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
    );
  }

  const crumbs = segments.slice(1).map((segment, index) => {
    const path = `/${segments.slice(0, index + 2).join("/")}`;
    const label =
      overrides[segment] || campaignNames[segment] || SEGMENT_LABELS[segment];
    const loading = !label && isIdSegment(segment);
    const displayLabel =
      label || segment.charAt(0).toUpperCase() + segment.slice(1);
    return { segment, displayLabel, loading, path };
  });

  return (
    <Breadcrumb>
      <BreadcrumbList>
        {crumbs.map((crumb, index) => (
          <Fragment key={crumb.path}>
            {index > 0 && <BreadcrumbSeparator />}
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

"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { EmptyState } from "@/components/shared/empty-state";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { Button } from "@/components/ui/button";

export function RecordNotFound({
  record,
  href,
  back,
}: {
  record: string;
  href?: string;
  back: string;
}) {
  const missing = usePathname().split("/").at(-1) ?? "";
  const { id } = useParams<{ id: string }>();

  return (
    <>
      <BreadcrumbOverride segment={missing} label="Not found" />
      {href ? null : <BreadcrumbOverride segment={id} label="Campaign" />}
      <EmptyState
        message={`${record} not found`}
        description="It does not exist, or it was deleted."
        action={
          <Button asChild variant="outline">
            <Link href={href ?? `/admin/campaigns/${id}`}>{back}</Link>
          </Button>
        }
      />
    </>
  );
}

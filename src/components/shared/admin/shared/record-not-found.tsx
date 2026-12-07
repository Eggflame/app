"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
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
  const { id, deliverableId } = useParams<{
    id: string;
    deliverableId?: string;
  }>();
  const [missing, other, otherLabel] = href
    ? [id, deliverableId, "Deliverable"]
    : [deliverableId, id, "Campaign"];

  return (
    <>
      {other ? <BreadcrumbOverride segment={other} label={otherLabel} /> : null}
      {missing ? (
        <BreadcrumbOverride segment={missing} label="Not found" />
      ) : null}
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

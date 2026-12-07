import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { OrganizationDetailSkeleton } from "@/components/shared/organization-detail-skeleton";
import { FieldSkeleton } from "@/components/shared/skeletons";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <OrganizationDetailSkeleton status>
      <SectionShell
        title="Channels & reach"
        description="Where this creator publishes content and audience size."
      >
        <Skeleton className="h-36 w-full rounded-md" />
      </SectionShell>
      <SectionShell
        title="Payout mode"
        description="How payouts are released after deliverables are approved."
      >
        <FieldSkeleton label="Mode" control="max-w-sm" />
      </SectionShell>
    </OrganizationDetailSkeleton>
  );
}

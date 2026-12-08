// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { OrganizationDetailSkeleton } from "@/components/shared/organization-detail-skeleton";
import { FieldSkeleton, TextSkeleton } from "@/components/shared/skeletons";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <OrganizationDetailSkeleton kind="creator">
      <SectionShell
        title="Channels & reach"
        description="Where this creator publishes content and audience size."
      >
        <Skeleton className="h-45 w-full rounded-lg sm:h-29" />
      </SectionShell>
      <SectionShell
        title="Payout mode"
        description="How payouts are released after deliverables are approved."
      >
        <FieldSkeleton
          label="Mode"
          control="max-w-sm"
          hint="Automatic releases payouts as soon as a deliverable is approved. Manual requires admin sign-off."
        />
      </SectionShell>
      <SectionShell
        title="Stripe Connect"
        description="Account used to send payouts to this creator."
      >
        <Skeleton className="h-64 w-full rounded-lg" />
      </SectionShell>
      <div className="pt-10">
        <SectionShell
          title="Self-billing"
          description="The creator's agreement that Eggflame issues invoices on their behalf."
        >
          <TextSkeleton width="w-64 max-w-full" />
        </SectionShell>
      </div>
    </OrganizationDetailSkeleton>
  );
}

// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { OrganizationDetailSkeleton } from "@/components/shared/organization-detail-skeleton";
import { AddressSkeleton, FieldSkeleton } from "@/components/shared/skeletons";
import { FieldGroup } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <OrganizationDetailSkeleton kind="brand">
      <SectionShell
        title="Stripe customer"
        description="A Stripe customer record exists for this brand and is used to issue invoices."
      >
        <Skeleton className="h-11.5 w-full rounded-lg" />
      </SectionShell>
      <SectionShell
        title="Billing address"
        description="Where invoices will be addressed. Synced to Stripe."
      >
        <FieldGroup>
          <FieldSkeleton label="Billing email" />
          <AddressSkeleton />
        </FieldGroup>
      </SectionShell>
      <div className="pb-10.5">
        <SectionShell
          title="Tax & invoicing"
          description="Tax identification and how invoices are issued."
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FieldSkeleton label="Tax ID" />
            <FieldSkeleton label="Tax ID type" />
            <FieldSkeleton
              label="Currency"
              description="Locked by the first finalized invoice."
            />
            <FieldSkeleton label="Payment terms (days)" control="max-w-32" />
          </div>
        </SectionShell>
      </div>
    </OrganizationDetailSkeleton>
  );
}

import { DetailRow } from "@/components/shared/admin/shared/detail-row";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import {
  EntityHeaderSkeleton,
  TextSkeleton,
} from "@/components/shared/skeletons";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <div className="container mx-auto space-y-6">
      <EntityHeaderSkeleton status />
      <div className="space-y-8">
        <SectionShell title="Payout" description="Line item">
          <dl className="divide-y divide-border/60 text-sm">
            <DetailRow label="Creator amount">
              <TextSkeleton className="justify-end text-sm" width="w-20" />
            </DetailRow>
          </dl>
        </SectionShell>
        <SectionShell
          title="Brand invoice"
          description="The invoice the brand pays. Payout unlocks once it is paid."
        >
          <Skeleton className="h-16 w-full rounded-lg" />
        </SectionShell>
        <SectionShell
          title="Transfer"
          description="Stripe Connect transfer from the platform to the creator's connected account."
        >
          <TextSkeleton width="w-32" />
        </SectionShell>
        <SectionShell
          title="Self-billed invoice"
          description="Issued on the creator's connected account once the transfer settles."
        >
          <TextSkeleton width="w-64 max-w-full" />
        </SectionShell>
      </div>
    </div>
  );
}

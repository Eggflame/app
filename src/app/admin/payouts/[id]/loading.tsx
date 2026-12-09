// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import { DetailRow } from "@/components/shared/admin/shared/detail-row";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import {
  EntityHeaderSkeleton,
  FieldSkeleton,
  LoadingPage,
  TextSkeleton,
} from "@/components/shared/skeletons";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <LoadingPage className="container mx-auto space-y-6">
      <EntityHeaderSkeleton status />
      <div className="space-y-8">
        <SectionShell title="Payout" description="Line item">
          <dl className="max-w-xl divide-y divide-border text-sm">
            <DetailRow label="Creator amount">
              <TextSkeleton className="justify-end text-sm" width="w-20" />
            </DetailRow>
          </dl>
        </SectionShell>
        <SectionShell
          title="Brand invoice"
          description="The invoice the brand pays. Payout unlocks once it is paid."
        >
          <Skeleton className="h-19 w-full max-w-xl rounded-lg sm:h-14.5" />
        </SectionShell>
        <SectionShell
          title="Transfer"
          description="Stripe Connect transfer from the platform to the creator's connected account."
        >
          <TextSkeleton width="w-28" />
          <FieldSkeleton
            label="Link a transfer made in the Stripe dashboard"
            control="max-w-md"
          />
        </SectionShell>
        <SectionShell
          title="Self-billed invoice"
          description="Issued on the creator's connected account once the transfer settles."
        >
          <TextSkeleton width="w-64 max-w-full" />
        </SectionShell>
      </div>
    </LoadingPage>
  );
}

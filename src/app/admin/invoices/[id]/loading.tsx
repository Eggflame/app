import { DetailRow } from "@/components/shared/admin/shared/detail-row";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import {
  EntityHeaderSkeleton,
  TextSkeleton,
} from "@/components/shared/skeletons";

export default function Loading() {
  return (
    <div className="container mx-auto space-y-6">
      <EntityHeaderSkeleton status action="w-32" />
      <SectionShell title="Invoice">
        <dl className="divide-y divide-border/60 text-sm">
          {["Amount", "Number", "Dates"].map((label) => (
            <DetailRow key={label} label={label}>
              <TextSkeleton className="justify-end text-sm" width="w-28" />
            </DetailRow>
          ))}
        </dl>
        <div className="divide-y divide-border/60">
          {[0, 1, 2, 3].map((line) => (
            <div key={line} className="flex justify-between gap-4 py-2.5">
              <div className="leading-tight">
                <TextSkeleton width="w-28" />
                <TextSkeleton className="text-xs" width="w-52" />
              </div>
              <TextSkeleton width="w-16" />
            </div>
          ))}
        </div>
      </SectionShell>
    </div>
  );
}

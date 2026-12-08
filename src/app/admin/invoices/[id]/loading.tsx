// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import { DetailRow } from "@/components/shared/admin/shared/detail-row";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import {
  EntityHeaderSkeleton,
  LoadingPage,
  TextSkeleton,
} from "@/components/shared/skeletons";

export default function Loading() {
  return (
    <LoadingPage className="container mx-auto space-y-6">
      <EntityHeaderSkeleton status action="w-32" />
      <SectionShell title="Invoice" description="Campaign">
        <div className="max-w-xl space-y-4">
          <dl className="divide-y divide-border text-sm">
            {["Amount", "Number", "Dates"].map((label) => (
              <DetailRow key={label} label={label}>
                <TextSkeleton className="justify-end text-sm" width="w-28" />
                {label === "Amount" && (
                  <TextSkeleton className="justify-end text-xs" width="w-20" />
                )}
                {label !== "Amount" && (
                  <TextSkeleton
                    className="justify-end text-sm sm:hidden"
                    width="w-24"
                  />
                )}
              </DetailRow>
            ))}
          </dl>
          <div className="divide-y divide-border">
            {[0, 1, 2, 3].map((line) => (
              <div key={line} className="flex justify-between gap-4 py-2.5">
                <div className="leading-tight">
                  <TextSkeleton width="w-28" />
                  <TextSkeleton className="text-xs" width="w-52" />
                </div>
                <TextSkeleton width="w-16" />
              </div>
            ))}
            {["Platform fee", "Total"].map((label) => (
              <div key={label} className="flex justify-between gap-4 py-2.5">
                <span className="text-sm">{label}</span>
                <TextSkeleton width="w-16" />
              </div>
            ))}
          </div>
        </div>
      </SectionShell>
    </LoadingPage>
  );
}

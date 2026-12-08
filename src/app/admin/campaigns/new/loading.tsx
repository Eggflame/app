// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { Heading } from "@/components/shared/navigation/heading";
import {
  ControlSkeleton,
  FieldSkeleton,
  LoadingPage,
  NotesSkeleton,
} from "@/components/shared/skeletons";
import { FieldGroup } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <LoadingPage className="space-y-10">
      <Heading title="New campaign" description="Draft until created" />
      <SectionShell title="Details">
        <FieldGroup>
          <FieldSkeleton label="Campaign name" />
          <FieldSkeleton label="Brief" control="h-28.5" />
          <FieldSkeleton
            label="Reference"
            description="Appears on the invoice."
            control="max-w-sm"
          />
          <FieldSkeleton label="Target go-live date" control="max-w-48" />
          <FieldSkeleton label="Payment terms (days)" control="max-w-32" />
        </FieldGroup>
      </SectionShell>
      <SectionShell
        title="Brand"
        description="Pick the customer for this campaign."
      >
        <div className="pb-6">
          <ControlSkeleton />
        </div>
      </SectionShell>
      <SectionShell
        title="Line items"
        description="Pick a brand first. Currency and tax follow the brand."
      >
        <Skeleton className="h-37.5 w-full rounded-lg sm:h-33" />
      </SectionShell>
      <NotesSkeleton />
    </LoadingPage>
  );
}

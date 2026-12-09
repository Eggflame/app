// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { Heading } from "@/components/shared/navigation/heading";
import {
  AddressSkeleton,
  FieldSkeleton,
  LoadingPage,
  NotesSkeleton,
} from "@/components/shared/skeletons";
import { FieldGroup } from "@/components/ui/field";

export default function Loading() {
  return (
    <LoadingPage className="space-y-10">
      <Heading title="New brand" description="Draft until created" />
      <SectionShell
        title="Identity"
        description="Brand name and primary contact."
      >
        <FieldGroup>
          <FieldSkeleton label="Brand name" />
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldSkeleton label="Contact name" />
            <FieldSkeleton label="Contact email" />
          </div>
        </FieldGroup>
      </SectionShell>
      <SectionShell
        title="Billing"
        description="Invoiced from day one. Currency cannot change once first invoice is finalized."
      >
        <FieldGroup>
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldSkeleton
              label="Billing email"
              description="Defaults to contact email if left blank."
            />
            <FieldSkeleton label="Currency" />
          </div>
          <AddressSkeleton />
        </FieldGroup>
      </SectionShell>
      <SectionShell
        title="Tax & invoicing"
        description="Tax identification and payment terms for this brand."
      >
        <FieldGroup>
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldSkeleton label="Tax ID" />
            <FieldSkeleton
              label="Tax ID type"
              description="Defaults to the country's primary type if blank."
            />
          </div>
          <FieldSkeleton label="Payment terms (days)" control="max-w-32" />
        </FieldGroup>
      </SectionShell>
      <NotesSkeleton />
    </LoadingPage>
  );
}

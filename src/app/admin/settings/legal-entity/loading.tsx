// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import { Heading } from "@/components/shared/navigation/heading";
import {
  AddressSkeleton,
  ControlSkeleton,
  FieldSkeleton,
  LoadingPage,
} from "@/components/shared/skeletons";
import { FieldGroup } from "@/components/ui/field";

export default function Loading() {
  return (
    <LoadingPage className="container mx-auto space-y-6">
      <Heading
        title="Legal entity"
        description="The company name, address and tax ID Eggflame uses on invoices."
      />
      <div className="space-y-8">
        <SectionShell
          title="Legal entity"
          description="Eggflame's legal name as it should appear on issued invoices."
        >
          <FieldGroup>
            <FieldSkeleton label="Legal name" />
            <FieldSkeleton
              label="Billing contact email"
              hint="Stamped on the buyer customer record Stripe uses for self-billed invoices. Required by Stripe before invoices can be issued."
            />
          </FieldGroup>
        </SectionShell>
        <SectionShell
          title="Registered address"
          description="The address printed on self-billed invoices."
        >
          <AddressSkeleton />
        </SectionShell>
        <SectionShell
          title="Tax identification"
          description="Tax ID printed on invoices (e.g. EU VAT number)."
          action={<ControlSkeleton className="w-32" />}
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FieldSkeleton label="Tax ID" />
            <FieldSkeleton label="Tax ID type" />
          </div>
        </SectionShell>
      </div>
    </LoadingPage>
  );
}

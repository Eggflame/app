import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import {
  EntityHeaderSkeleton,
  FieldSkeleton,
} from "@/components/shared/skeletons";
import { FieldGroup } from "@/components/ui/field";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export function OrganizationDetailSkeleton({
  children,
  status,
}: {
  status?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="container mx-auto space-y-6">
      <EntityHeaderSkeleton status={status} />
      <Tabs value="overview" className="w-full space-y-6">
        <div className="border-b border-border/60">
          <TabsList className="justify-start -mb-px" variant="line">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="people">People</TabsTrigger>
            <TabsTrigger value="campaigns">Campaigns</TabsTrigger>
          </TabsList>
        </div>
        <div className="space-y-10">
          <SectionShell
            title="Details"
            description="Name and notes only admins see."
          >
            <FieldGroup>
              <FieldSkeleton label="Name" />
              <FieldSkeleton label="Internal notes" control="h-24" />
            </FieldGroup>
          </SectionShell>
          {children}
        </div>
      </Tabs>
    </div>
  );
}

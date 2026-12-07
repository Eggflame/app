import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import {
  EntityHeaderSkeleton,
  FieldSkeleton,
} from "@/components/shared/skeletons";
import { FieldGroup } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

export function OrganizationDetailSkeleton({
  children,
  kind,
}: {
  kind: "brand" | "creator";
  children: React.ReactNode;
}) {
  return (
    <div className="container mx-auto space-y-6">
      <EntityHeaderSkeleton
        status={kind === "creator"}
        phoneLines={kind === "brand" ? 1 : 0}
      />
      <Tabs value="overview" className="w-full space-y-6">
        <div className="border-b border-border/60">
          <TabsList className="justify-start -mb-px" variant="line">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="people">
              People
              {kind === "brand" && <Skeleton className="h-4 w-5" />}
            </TabsTrigger>
            <TabsTrigger value="campaigns">Campaigns</TabsTrigger>
          </TabsList>
        </div>
        <div className="space-y-10">
          <SectionShell
            title="Details"
            description="Name and notes only admins see."
          >
            <FieldGroup>
              <FieldSkeleton
                label={kind === "brand" ? "Name" : "Creator name"}
              />
              <FieldSkeleton label="Internal notes" control="h-24" />
            </FieldGroup>
          </SectionShell>
          {children}
          <SectionShell
            title="API keys"
            description="Members create keys in their Settings. Revoking a key blocks it right away."
          >
            <Skeleton className="h-33.5 w-full rounded-lg" />
          </SectionShell>
          <SectionShell
            title={`Delete this ${kind}`}
            description={`Permanently remove this ${kind} and all related data. This cannot be undone.`}
          >
            <Skeleton className="h-21 w-full" />
          </SectionShell>
        </div>
      </Tabs>
    </div>
  );
}

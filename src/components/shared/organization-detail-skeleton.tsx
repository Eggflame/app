import { DataTableSkeleton } from "@/components/data-table/data-table-skeleton";
import { SectionShell } from "@/components/shared/admin/shared/section-shell";
import {
  EntityHeaderSkeleton,
  FieldSkeleton,
  LoadingPage,
} from "@/components/shared/skeletons";
import { TabsSkeleton } from "@/components/shared/tabs-skeleton";
import { FieldGroup } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";

export function OrganizationDetailSkeleton({
  children,
  kind,
}: {
  kind: "brand" | "creator";
  children: React.ReactNode;
}) {
  return (
    <LoadingPage className="container mx-auto space-y-6">
      <EntityHeaderSkeleton
        status={kind === "creator"}
        phoneLines={kind === "brand" ? 1 : 0}
      />
      <div className="flex flex-col gap-2 space-y-6">
        <TabsSkeleton
          tabs={{
            overview: {
              label: "Overview",
              panel: (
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
                    <Skeleton className="h-25 w-full sm:h-23" />
                  </SectionShell>
                </div>
              ),
            },
            people: {
              label: (
                <>
                  People
                  {kind === "brand" && <Skeleton className="h-4 w-5" />}
                </>
              ),
              panel: (
                <DataTableSkeleton
                  columns={[
                    { label: "Member", twoLines: true },
                    { label: "Role" },
                    { label: "Joined" },
                    {},
                  ]}
                  rows={2}
                  action="w-32"
                />
              ),
            },
            campaigns: {
              label: "Campaigns",
              panel: (
                <DataTableSkeleton
                  columns={[
                    { label: "Campaign", minSize: 220 },
                    { label: "Status", size: 124 },
                    {
                      label: kind === "brand" ? "Creators" : "Brand",
                      size: 220,
                      hideOnMobile: true,
                    },
                    { label: "Created", size: 130, hideOnMobile: true },
                  ]}
                  rows={2}
                  filters={["w-24"]}
                  action={kind === "brand" ? "w-32" : undefined}
                />
              ),
            },
          }}
        />
      </div>
    </LoadingPage>
  );
}

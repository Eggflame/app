import type { ReactNode } from "react";
import { EntityHeader } from "@/components/shared/admin/shared/entity-header";
import { TabCount } from "@/components/shared/admin/shared/tab-count";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import type { StatusKind } from "@/components/shared/status-registry";
import {
  AnimatedTabs,
  AnimatedTabsContent,
} from "@/components/ui/animated-tabs";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDate } from "@/lib/format";
import type { Invitation } from "./invitations-columns";
import type { Member } from "./members-columns";
import { PeopleDataTable } from "./people-data-table";

interface OrganizationDetailTabsProps {
  organizationId: string;
  name: string;
  createdAt: Date | string;
  members: Member[];
  invitations: Invitation[];
  campaignsCount: number;
  /** Contents of the Overview tab: the type-specific settings form followed by the delete section. */
  overview: ReactNode;
  /** Contents of the Campaigns tab (the type-specific campaigns table). */
  campaigns: ReactNode;
  /** Type-specific header fact line (e.g. brand outstanding balance). */
  fact?: ReactNode;
  status?: string;
  statusKind?: StatusKind;
  actions?: ReactNode;
  /** Blocks editing a member's email once the organization can be paid out. */
  emailLocked?: boolean;
}

export function OrganizationDetailTabs({
  organizationId,
  name,
  createdAt,
  members,
  invitations,
  campaignsCount,
  overview,
  campaigns,
  fact,
  status,
  statusKind,
  actions,
  emailLocked,
}: OrganizationDetailTabsProps) {
  const pendingInvitations = invitations.filter(
    (i) => i.status === "pending",
  ).length;
  const peopleCount = members.length + pendingInvitations;

  return (
    <div className="container mx-auto space-y-6">
      <BreadcrumbOverride segment={organizationId} label={name} />

      <EntityHeader
        name={name}
        status={status}
        statusKind={statusKind}
        fact={fact}
        createdAt={formatDate(createdAt)}
        actions={actions}
      />

      <AnimatedTabs
        defaultValue="overview"
        urlParam="tab"
        tabs={["overview", "people", "campaigns"]}
        className="w-full space-y-6"
      >
        <div className="border-b border-border/60">
          <TabsList className="justify-start -mb-px" variant="line">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="people">
              People
              <TabCount>{peopleCount}</TabCount>
            </TabsTrigger>
            <TabsTrigger value="campaigns">
              Campaigns
              <TabCount>{campaignsCount}</TabCount>
            </TabsTrigger>
          </TabsList>
        </div>

        <AnimatedTabsContent value="overview">{overview}</AnimatedTabsContent>

        <AnimatedTabsContent value="people">
          <PeopleDataTable
            members={members}
            invitations={invitations}
            organizationId={organizationId}
            emailLocked={emailLocked}
          />
        </AnimatedTabsContent>

        <AnimatedTabsContent value="campaigns">{campaigns}</AnimatedTabsContent>
      </AnimatedTabs>
    </div>
  );
}

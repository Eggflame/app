import type { ReactNode } from "react";
import { EntityHeader } from "@/components/shared/admin/shared/entity-header";
import { TabCount } from "@/components/shared/admin/shared/tab-count";
import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import {
  AnimatedTabs,
  AnimatedTabsContent,
} from "@/components/ui/animated-tabs";
import { TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatDate } from "@/lib/format";
import { DeleteOrganizationSection } from "./delete-organization-section";
import type { Invitation } from "./invitations-columns";
import type { Member } from "./members-columns";
import { OrganizationNotesForm } from "./organization-notes-form";
import { PeopleDataTable } from "./people-data-table";

interface OrganizationDetailTabsProps {
  organizationId: string;
  name: string;
  createdAt: Date | string;
  type: "brand" | "creator";
  members: Member[];
  invitations: Invitation[];
  campaignsCount: number;
  /** Reason deletion is blocked, or null when the organization is deletable. */
  deleteBlocker: string | null;
  /** Admin-only notes, never surfaced on invoices, emails, or brand/creator pages. */
  internalNotes: string | null;
  /** Contents of the Overview tab (the type-specific settings form). */
  overview: ReactNode;
  /** Contents of the Campaigns tab (the type-specific campaigns table). */
  campaigns: ReactNode;
  /** Type-specific header fact line (e.g. brand outstanding balance). */
  fact?: ReactNode;
}

export function OrganizationDetailTabs({
  organizationId,
  name,
  createdAt,
  type,
  members,
  invitations,
  campaignsCount,
  deleteBlocker,
  internalNotes,
  overview,
  campaigns,
  fact,
}: OrganizationDetailTabsProps) {
  const pendingInvitations = invitations.filter(
    (i) => i.status === "pending",
  ).length;
  const peopleCount = members.length + pendingInvitations;

  return (
    <div className="container mx-auto space-y-6">
      <BreadcrumbOverride segment={organizationId} label={name} />

      <EntityHeader name={name} fact={fact} createdAt={formatDate(createdAt)} />

      <AnimatedTabs
        defaultValue="overview"
        urlParam="tab"
        tabs={["overview", "people", "campaigns", "danger"]}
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
            <TabsTrigger value="danger">Danger Zone</TabsTrigger>
          </TabsList>
        </div>

        <AnimatedTabsContent value="overview">{overview}</AnimatedTabsContent>

        <AnimatedTabsContent value="people">
          <PeopleDataTable
            members={members}
            invitations={invitations}
            organizationId={organizationId}
          />
        </AnimatedTabsContent>

        <AnimatedTabsContent value="campaigns">{campaigns}</AnimatedTabsContent>

        <AnimatedTabsContent value="danger">
          <DeleteOrganizationSection
            organizationId={organizationId}
            organizationName={name}
            type={type}
            blocker={deleteBlocker}
          />
        </AnimatedTabsContent>
      </AnimatedTabs>

      <OrganizationNotesForm
        organizationId={organizationId}
        internalNotes={internalNotes}
      />
    </div>
  );
}

// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import type { Metadata } from "next";
import { Heading } from "@/components/shared/navigation/heading";
import { MembersDataTable } from "@/features/platform/components/members-data-table";
import { NoPlatformState } from "@/features/platform/components/no-platform-state";
import { getPlatform, getPlatformMembers } from "@/features/platform/db";
import { requireAdmin } from "@/lib/auth-helpers";

export const metadata: Metadata = { title: "Members · Settings" };

async function MembersPage() {
  await requireAdmin();
  const [platform, members] = await Promise.all([
    getPlatform(),
    getPlatformMembers(),
  ]);

  return (
    <div className="container mx-auto space-y-6">
      <Heading
        title="Members"
        description="The people who can sign in to the Eggflame admin."
      />
      {platform ? (
        <MembersDataTable
          data={members}
          organizationId={platform.organizationId}
        />
      ) : (
        <NoPlatformState />
      )}
    </div>
  );
}

export default MembersPage;

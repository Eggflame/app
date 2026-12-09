// biome-ignore-all lint/plugin/no-html-in-route-file: #891 moves this markup into feature components
import { PageTitle } from "@/components/shared/page-title";
import { AccountSettings } from "@/features/account/components/account-settings";
import { ApiKeySettings } from "@/features/api-keys/components/api-key-settings";
import { getOrganizationApiKeys } from "@/features/api-keys/db";
import { ConnectStripeButton } from "@/features/creator-app/components/connect-stripe-button";
import { ChannelsForm } from "@/features/creator-app/components/settings/channels-form";
import { CountryField } from "@/features/creator-app/components/settings/country-field";
import { InlineNameField } from "@/features/creator-app/components/settings/inline-name-field";
import { PayoutStatus } from "@/features/creator-app/components/settings/payout-status";
import { SettingsSection } from "@/features/creator-app/components/settings/settings-section";
import { getCreatorChannels } from "@/features/creator-app/db";
import { loadPayoutSetupState } from "@/features/creator-app/payout-setup";
import { TeamSettings } from "@/features/team/components/team-settings";
import { getOrganizationTeamMembers } from "@/features/team/db";
import { toTeamMemberRows } from "@/features/team/members";
import { requireCreator } from "@/lib/auth-helpers";
import { getLocale } from "@/lib/locale";

export default async function CreatorSettingsPage() {
  const { user, organization, creator } = await requireCreator();
  const [channels, payoutSetup, memberSources, apiKeys, locale] =
    await Promise.all([
      getCreatorChannels(creator.id),
      loadPayoutSetupState(creator),
      getOrganizationTeamMembers(organization.id),
      getOrganizationApiKeys(organization.id),
      getLocale(),
    ]);
  const members = toTeamMemberRows(memberSources, user.id);

  return (
    <div className="flex flex-col gap-6">
      <PageTitle>Settings</PageTitle>
      <div className="flex flex-col">
        <SettingsSection
          title="Profile"
          description="How brands and Eggflame see you. Saves when you leave a field."
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <InlineNameField defaultValue={organization.name} />
            <CountryField
              defaultValue={creator.taxCountry}
              lockedByStripe={Boolean(creator.stripeAccountId)}
            />
          </div>
        </SettingsSection>
        <SettingsSection
          title="Channels"
          description="Where you publish. Paste a link or type a handle."
        >
          <ChannelsForm channels={channels} />
        </SettingsSection>
        <SettingsSection
          title="Payouts"
          description="Bank account and identity, managed on Stripe."
        >
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3">
            <PayoutStatus state={payoutSetup} />
            <ConnectStripeButton
              label="Manage payout details"
              variant="outline"
            />
          </div>
        </SettingsSection>
        <SettingsSection
          title="Team"
          description="Every member has full access to this account."
        >
          <TeamSettings members={members} locale={locale} />
        </SettingsSection>
        <SettingsSection
          title="API keys"
          description="Keys give read access to your campaigns and payouts through the Eggflame API."
        >
          <ApiKeySettings keys={apiKeys} locale={locale} />
        </SettingsSection>
        <SettingsSection title="Account" description="Your name and password.">
          <AccountSettings userName={user.name} />
        </SettingsSection>
      </div>
    </div>
  );
}

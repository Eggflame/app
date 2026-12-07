import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const FEATURES_DIR = join(process.cwd(), "src/features");

type Client =
  | "actionClient"
  | "sessionActionClient"
  | "adminActionClient"
  | "adminContextClient"
  | "creatorContextClient"
  | "creatorActionClient"
  | "brandActionClient"
  | "organizationActionClient";

const EXPECTED: Record<string, Client> = {
  "account/actions/change-password.ts": "organizationActionClient",
  "account/actions/update-name.ts": "organizationActionClient",
  "admins/actions/admin-cancel-invitation.ts": "adminActionClient",
  "admins/actions/admin-delete-organization.ts": "adminActionClient",
  "admins/actions/admin-invite-member.ts": "adminActionClient",
  "admins/actions/admin-remove-member.ts": "adminActionClient",
  "admins/actions/admin-search-records.ts": "adminContextClient",
  "admins/actions/admin-update-organization.ts": "adminActionClient",
  "api-keys/actions/admin-revoke-api-key.ts": "adminActionClient",
  "api-keys/actions/create-api-key.ts": "organizationActionClient",
  "api-keys/actions/revoke-api-key.ts": "organizationActionClient",
  "auth/actions/admin-delete-user.ts": "adminActionClient",
  "auth/actions/admin-update-user.ts": "adminActionClient",
  "auth/actions/login.ts": "actionClient",
  "auth/actions/request-invitation-link.ts": "actionClient",
  "auth/actions/request-password-reset.ts": "actionClient",
  "auth/actions/resend-invitation.ts": "adminActionClient",
  "auth/actions/set-password.ts": "sessionActionClient",
  "brand-app/actions/update-billing-info.ts": "brandActionClient",
  "brands/actions/admin-create-brand.ts": "adminActionClient",
  "brands/actions/admin-save-billing-info.ts": "adminActionClient",
  "campaigns/actions/admin-campaign.ts": "adminActionClient",
  "campaigns/actions/admin-duplicate-campaign.ts": "adminActionClient",
  "campaigns/actions/admin-set-campaign-archived.ts": "adminActionClient",
  "campaigns/actions/get-fx-rates.ts": "adminActionClient",
  "creator-app/actions/complete-onboarding.ts": "creatorActionClient",
  "creator-app/actions/connect-stripe.ts": "creatorContextClient",
  "creator-app/actions/update-channels.ts": "creatorActionClient",
  "creator-app/actions/update-country.ts": "creatorActionClient",
  "creator-app/actions/update-creator-name.ts": "creatorActionClient",
  "creators/actions/admin-add-creator.ts": "adminActionClient",
  "creators/actions/admin-update-creator-channels.ts": "adminActionClient",
  "creators/actions/admin-update-creator-settings.ts": "adminActionClient",
  "deliverables/actions/admin-bulk-approve-deliverables.ts":
    "adminActionClient",
  "deliverables/actions/admin-deliverable.ts": "adminActionClient",
  "deliverables/actions/admin-mark-deliverable-published.ts":
    "adminActionClient",
  "deliverables/actions/admin-tracked-link.ts": "adminActionClient",
  "invoices/actions/admin-issue-replacement-invoice.ts": "adminActionClient",
  "invoices/actions/admin-retry-campaign-invoice.ts": "adminActionClient",
  "invoices/actions/admin-void-invoice.ts": "adminActionClient",
  "notifications/actions/admin-bulk-delete-notifications.ts":
    "adminActionClient",
  "notifications/actions/admin-bulk-mark-notifications-read.ts":
    "adminActionClient",
  "notifications/actions/admin-mark-all-notifications-read.ts":
    "adminActionClient",
  "notifications/actions/admin-mark-notification-read.ts": "adminActionClient",
  "payouts/actions/admin-bulk-release-payouts.ts": "adminActionClient",
  "payouts/actions/admin-link-payout-transfer.ts": "adminActionClient",
  "payouts/actions/admin-release-single-payout.ts": "adminActionClient",
  "platform/actions/admin-save-platform-settings.ts": "adminActionClient",
  "self-billed-invoices/actions/admin-retry.ts": "adminActionClient",
  "team/actions/invite-teammate.ts": "organizationActionClient",
  "team/actions/remove-teammate.ts": "organizationActionClient",
};

const MATCHERS: Record<Client, RegExp> = {
  actionClient: /(?<![A-Za-z])actionClient\b/,
  sessionActionClient: /\bsessionActionClient\b/,
  adminActionClient: /\badminActionClient\b/,
  adminContextClient: /\badminContextClient\b/,
  creatorContextClient: /\bcreatorContextClient\b/,
  creatorActionClient: /\bcreatorActionClient\b/,
  brandActionClient: /\bbrandActionClient\b/,
  organizationActionClient: /\borganizationActionClient\b/,
};

function actionFiles(): string[] {
  return readdirSync(FEATURES_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((feature) => {
      const dir = join(FEATURES_DIR, feature.name, "actions");
      let files: string[];
      try {
        files = readdirSync(dir);
      } catch {
        return [];
      }
      return files
        .filter(
          (name) =>
            name.endsWith(".ts") &&
            name !== "index.ts" &&
            !name.endsWith(".test.ts"),
        )
        .map((name) => `${feature.name}/actions/${name}`);
    })
    .sort();
}

function clientsUsed(relativePath: string): Client[] {
  const source = readFileSync(join(FEATURES_DIR, relativePath), "utf8");
  return (Object.keys(MATCHERS) as Client[]).filter((client) =>
    MATCHERS[client].test(source),
  );
}

describe("action clients", () => {
  it("has an expectation for every action module", () => {
    expect(actionFiles()).toEqual(Object.keys(EXPECTED).sort());
  });

  it.each(Object.entries(EXPECTED))("%s mounts on %s", (path, client) => {
    expect(clientsUsed(path)).toEqual([client]);
  });
});

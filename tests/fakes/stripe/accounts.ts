import { asRecord, asString, asStringArray, asStringRecord } from "../encoding";
import { STRIPE_ROUTES } from "../routes";
import type { RouteHandlers } from "../service";
import { isRecord } from "../service";
import { idempotentPosts } from "./idempotency";
import { invalidRequest, nowIso, ok, withRecord } from "./shared";
import type { StripeStore } from "./store";

/**
 * v2 core accounts and account links (creator Connect onboarding). Unlike the
 * v1 surface these speak JSON on the wire, and `GET /v2/core/accounts/:id`
 * only returns the sections named by `include` — mirrored here because the
 * app's `deriveCreatorStripeAccount` depends on those sections being present.
 *
 * A freshly created account starts unverified: both capabilities `pending` and
 * one user-action requirement outstanding. `setVerified` flips it to the state
 * a fully onboarded creator has (capabilities `active`, no requirements).
 */

export type CapabilityStatus = "pending" | "active" | "restricted";

export interface RequirementEntry {
  awaiting_action_from: "user" | "stripe";
  description: string;
}

export interface AccountRecord {
  id: string;
  contact_email: string | null;
  display_name: string | null;
  dashboard: string;
  country: string;
  currency: string;
  metadata: Record<string, string>;
  merchantStatus: CapabilityStatus;
  recipientStatus: CapabilityStatus;
  requirementEntries: RequirementEntry[];
  minimumDeadlineStatus: string | null;
  businessIdNumberTypes: string[];
  individualIdNumberTypes: string[];
  /** Destination-currency conversion applied by cross-currency transfers. */
  fxRate: number;
  created: string;
}

export interface ConnectAccountSeed {
  id?: string;
  verified?: boolean;
  country?: string;
  currency?: string;
  email?: string | null;
  displayName?: string | null;
  metadata?: Record<string, string>;
  businessIdNumberTypes?: string[];
  individualIdNumberTypes?: string[];
  fxRate?: number;
}

type AccountRoutes = RouteHandlers<
  | typeof STRIPE_ROUTES.createAccount
  | typeof STRIPE_ROUTES.getAccount
  | typeof STRIPE_ROUTES.createAccountLink
>;

const COUNTRY_CURRENCIES: Record<string, string> = {
  us: "usd",
  gb: "gbp",
  ch: "chf",
};

function currencyForCountry(country: string): string {
  return COUNTRY_CURRENCIES[country] ?? "eur";
}

const ONBOARDING_ENTRY: RequirementEntry = {
  awaiting_action_from: "user",
  description: "Provide identity verification information",
};

export function seedAccount(
  store: StripeStore,
  seed: ConnectAccountSeed = {},
): string {
  const id = seed.id ?? store.nextId("acct");
  const country = (seed.country ?? "de").toLowerCase();
  const verified = seed.verified ?? false;

  store.accounts.set(id, {
    id,
    contact_email: seed.email ?? null,
    display_name: seed.displayName ?? null,
    dashboard: "express",
    country,
    currency: (seed.currency ?? currencyForCountry(country)).toLowerCase(),
    metadata: seed.metadata ?? {},
    merchantStatus: verified ? "active" : "pending",
    recipientStatus: verified ? "active" : "pending",
    requirementEntries: verified ? [] : [ONBOARDING_ENTRY],
    minimumDeadlineStatus: verified ? null : "currently_due",
    businessIdNumberTypes: seed.businessIdNumberTypes ?? [],
    individualIdNumberTypes: seed.individualIdNumberTypes ?? [],
    fxRate: seed.fxRate ?? 1,
    created: nowIso(),
  });

  return id;
}

export function setAccountVerified(
  store: StripeStore,
  id: string,
  verified: boolean,
): boolean {
  const account = store.accounts.get(id);
  if (!account) {
    return false;
  }

  account.merchantStatus = verified ? "active" : "pending";
  account.recipientStatus = verified ? "active" : "pending";
  account.requirementEntries = verified ? [] : [ONBOARDING_ENTRY];
  account.minimumDeadlineStatus = verified ? null : "currently_due";

  return true;
}

function identitySection(account: AccountRecord): Record<string, unknown> {
  return {
    country: account.country,
    business_details: account.businessIdNumberTypes.length
      ? {
          id_numbers: account.businessIdNumberTypes.map((type) => ({ type })),
        }
      : null,
    individual: account.individualIdNumberTypes.length
      ? {
          id_numbers: account.individualIdNumberTypes.map((type) => ({
            type,
          })),
        }
      : null,
  };
}

function requirementsSection(account: AccountRecord): Record<string, unknown> {
  return {
    collector: "stripe",
    entries: account.requirementEntries.map((entry) => ({
      awaiting_action_from: entry.awaiting_action_from,
      description: entry.description,
      errors: [],
      minimum_deadline: account.minimumDeadlineStatus
        ? { status: account.minimumDeadlineStatus }
        : null,
      reference: null,
    })),
    summary: {
      minimum_deadline: account.minimumDeadlineStatus
        ? { status: account.minimumDeadlineStatus, time: null }
        : null,
    },
  };
}

function merchantSection(account: AccountRecord): Record<string, unknown> {
  return {
    capabilities: {
      card_payments: { requested: true, status: account.merchantStatus },
    },
  };
}

function recipientSection(account: AccountRecord): Record<string, unknown> {
  return {
    capabilities: {
      stripe_balance: {
        stripe_transfers: { requested: true, status: account.recipientStatus },
      },
    },
  };
}

function defaultsSection(account: AccountRecord): Record<string, unknown> {
  return {
    currency: account.currency,
    locales: [],
    responsibilities: {
      fees_collector: "application",
      losses_collector: "application",
    },
  };
}

/**
 * The account sections `include` can ask for, keyed by the name the API uses.
 * A dotted key nests, which is how `configuration.merchant` and
 * `configuration.recipient` land in one `configuration` object.
 */
const SECTIONS = {
  identity: identitySection,
  requirements: requirementsSection,
  "configuration.merchant": merchantSection,
  "configuration.recipient": recipientSection,
  defaults: defaultsSection,
} as const;

export type AccountSection = keyof typeof SECTIONS;

export const ACCOUNT_SECTIONS = Object.keys(SECTIONS) as AccountSection[];

function serializeAccount(
  account: AccountRecord,
  include: readonly string[],
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    id: account.id,
    object: "v2.core.account",
    applied_configurations: ["merchant", "recipient"],
    contact_email: account.contact_email,
    display_name: account.display_name,
    dashboard: account.dashboard,
    metadata: account.metadata,
    created: account.created,
    livemode: false,
  };

  for (const name of include) {
    if (!Object.hasOwn(SECTIONS, name)) {
      continue;
    }
    const section = SECTIONS[name as AccountSection];

    const [head, nested] = name.split(".");
    if (nested === undefined) {
      body[head] = section(account);
      continue;
    }

    const parent = body[head];
    body[head] = {
      ...(isRecord(parent) ? parent : {}),
      [nested]: section(account),
    };
  }

  return body;
}

export function accountRoutes(store: StripeStore): AccountRoutes {
  return idempotentPosts(
    store.idempotency,
    {
      [STRIPE_ROUTES.createAccount]: (request) => {
        const body = asRecord(request.json);
        const identity = asRecord(body.identity);
        const country = asString(identity.country);

        if (!country) {
          return invalidRequest("Missing required param: identity[country].");
        }

        const id = seedAccount(store, {
          country,
          email: asString(body.contact_email) ?? null,
          displayName: asString(body.display_name) ?? null,
          metadata: asStringRecord(body.metadata),
        });

        const account = store.accounts.get(id);
        return ok(account ? serializeAccount(account, ACCOUNT_SECTIONS) : {});
      },

      [STRIPE_ROUTES.getAccount]: (request) =>
        withRecord(store.accounts, request.params.id, "account", (account) =>
          ok(serializeAccount(account, asStringArray(request.input.include))),
        ),

      [STRIPE_ROUTES.createAccountLink]: (request) => {
        const body = asRecord(request.json);
        const accountId = asString(body.account);

        if (!accountId) {
          return invalidRequest("Missing required param: account.");
        }

        return withRecord(store.accounts, accountId, "account", (account) =>
          ok({
            object: "v2.core.account_link",
            account: account.id,
            created: nowIso(),
            expires_at: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
            url: `https://fake.stripe.local/setup/e/${account.id}`,
            use_case: asRecord(body.use_case),
          }),
        );
      },
    },
    { keepFailures: false },
  );
}

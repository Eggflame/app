import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import {
  CampaignLifecycleMock,
  type InvoiceState,
  type Level,
  type MockInitialState,
  type SelfBilledLevel,
} from "@/features/campaigns/components/admin/campaign-lifecycle-mock";
import { CampaignSettlementV2Mock } from "@/features/campaigns/components/admin/campaign-settlement-v2/mock";
import type { CampaignStatus } from "@/features/campaigns/status";
import { requireAdmin } from "@/lib/auth-helpers";

type SearchParams = Record<string, string | string[] | undefined>;

function pick<T extends string>(
  value: string | string[] | undefined,
  allowed: readonly T[],
): T | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return v && (allowed as readonly string[]).includes(v) ? (v as T) : undefined;
}

function parseInitial(sp: SearchParams): MockInitialState {
  return {
    status: pick<CampaignStatus>(sp.status, [
      "draft",
      "active",
      "completed",
      "cancelled",
    ]),
    invoice: pick<InvoiceState>(sp.invoice, [
      "none",
      "draft",
      "open",
      "paid",
      "uncollectible",
      "void",
    ]),
    deliverables: pick<Level>(sp.deliverables, ["none", "partial", "all"]),
    released: pick<Level>(sp.released, ["none", "partial", "all"]),
    selfBilled: pick<SelfBilledLevel>(sp.selfbilled, [
      "none",
      "partial",
      "all",
      "failed",
    ]),
    platformFee:
      sp.fee === undefined ? undefined : sp.fee === "1" || sp.fee === "true",
  };
}

export default async function CampaignLifecycleMockPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireAdmin();

  const sp = await searchParams;
  const initial = parseInitial(sp);
  const version = Array.isArray(sp.v) ? sp.v[0] : sp.v;

  return (
    <>
      <BreadcrumbOverride segment="mock" label="Lifecycle mock" />
      {version === "2" ? (
        <CampaignSettlementV2Mock initial={initial} />
      ) : (
        <CampaignLifecycleMock initial={initial} />
      )}
    </>
  );
}

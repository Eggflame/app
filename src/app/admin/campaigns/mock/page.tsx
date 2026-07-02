import { BreadcrumbOverride } from "@/components/shared/navigation/breadcrumb-context";
import { CampaignSettlementV2Mock } from "@/features/campaigns/components/admin/campaign-settlement-v2/mock";
import type {
  MockInitialState,
  MockLevel,
  MockSelfBilledLevel,
} from "@/features/campaigns/components/admin/campaign-settlement-v2/state";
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
    status: pick(sp.status, ["draft", "active", "completed", "cancelled"]),
    invoice: pick(sp.invoice, [
      "none",
      "draft",
      "open",
      "paid",
      "uncollectible",
      "void",
    ]),
    deliverables: pick<MockLevel>(sp.deliverables, ["none", "partial", "all"]),
    released: pick<MockLevel>(sp.released, ["none", "partial", "all"]),
    selfBilled: pick<MockSelfBilledLevel>(sp.selfbilled, [
      "none",
      "partial",
      "all",
      "failed",
    ]),
    platformFee:
      sp.fee === undefined ? undefined : sp.fee === "1" || sp.fee === "true",
  };
}

export default async function CampaignSettlementMockPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireAdmin();

  const sp = await searchParams;
  const initial = parseInitial(sp);

  return (
    <>
      <BreadcrumbOverride segment="mock" label="Settlement mock" />
      <CampaignSettlementV2Mock initial={initial} />
    </>
  );
}

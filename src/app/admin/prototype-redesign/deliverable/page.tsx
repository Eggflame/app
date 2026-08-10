import { DeliverableStub } from "@/features/campaigns/components/admin/campaign-settlement/prototype/deliverable-stub";
import { requireAdmin } from "@/lib/auth-helpers";

type Params = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function DeliverableStubPage({
  searchParams,
}: {
  searchParams: Promise<Params>;
}) {
  await requireAdmin();
  const params = await searchParams;
  const name = first(params.name);
  const platform = first(params.platform);

  return (
    <DeliverableStub
      name={name}
      brief={first(params.brief)}
      amount={first(params.amount)}
      status={first(params.status)}
      slug={name ? (first(params.slug) ?? null) : undefined}
      destination={first(params.dest)}
      publication={
        name
          ? platform
            ? {
                platform,
                channel: first(params.channel) ?? "",
                date: first(params.date) ?? "",
              }
            : null
          : undefined
      }
    />
  );
}

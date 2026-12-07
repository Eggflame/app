import Link from "next/link";
import { AddIcon } from "@/components/icons";
import { Button } from "@/components/ui/button";

export function NewCampaignButton({ brandId }: { brandId?: string }) {
  return (
    <Button size="sm" asChild>
      <Link
        href={
          brandId
            ? `/admin/campaigns/new?brandId=${brandId}`
            : "/admin/campaigns/new"
        }
      >
        <AddIcon data-icon="inline-start" className="sm:hidden" />
        <span className="hidden sm:inline">New Campaign</span>
      </Link>
    </Button>
  );
}

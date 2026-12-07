import { ApiKeyIcon, SpinnerIcon } from "@/components/icons";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import type { ApiKeyRow } from "@/features/api-keys/db";
import { formatUtcShortDay } from "@/features/brand-app/home";

interface ApiKeyListProps {
  keys: ApiKeyRow[];
  locale: string;
  revokingId: string | null;
  onRevoke: (keyId: string) => void;
}

export function ApiKeyList({
  keys,
  locale,
  revokingId,
  onRevoke,
}: ApiKeyListProps) {
  if (keys.length === 0) {
    return (
      <EmptyState
        variant="panel"
        icon={ApiKeyIcon}
        message="No API keys yet"
        description="Create a key above to call the API."
      />
    );
  }

  return (
    <ul className="divide-y divide-border" aria-label="API keys">
      {keys.map((apiKey) => {
        const isRevoking = revokingId === apiKey.id;
        const lastUsed = apiKey.lastRequest
          ? `Last used ${formatUtcShortDay(apiKey.lastRequest, locale)}`
          : "Never used";

        return (
          <li
            key={apiKey.id}
            className="flex items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-foreground">
                {apiKey.name || "Unnamed key"}
              </p>
              <p className="truncate text-xs text-muted-foreground">
                <span className="font-mono">{apiKey.start ?? ""}…</span>
                {` · Created ${formatUtcShortDay(apiKey.createdAt, locale)} · ${lastUsed}`}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={revokingId !== null}
              onClick={() => onRevoke(apiKey.id)}
              aria-label={`Revoke ${apiKey.name || "Unnamed key"}`}
            >
              {isRevoking && <SpinnerIcon className="size-4 animate-spin" />}
              Revoke
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

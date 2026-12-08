"use client";

import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { adminRevokeApiKeyAction } from "@/features/api-keys/actions/admin-revoke-api-key";
import { ApiKeyList } from "@/features/api-keys/components/api-key-list";
import type { ApiKeyRow } from "@/features/api-keys/db";
import { whenSucceeded } from "@/lib/when-succeeded";

interface AdminApiKeysProps {
  organizationId: string;
  keys: ApiKeyRow[];
  locale: string;
}

export function AdminApiKeys({
  organizationId,
  keys,
  locale,
}: AdminApiKeysProps) {
  const revoke = useAction(adminRevokeApiKeyAction, {
    onError: ({ error }) => {
      toast.error(error.serverError ?? "Could not revoke the key");
    },
  });

  return (
    <ApiKeyList
      keys={keys}
      locale={locale}
      revokingId={revoke.isPending ? (revoke.input?.keyId ?? null) : null}
      onRevoke={(keyId) =>
        whenSucceeded(revoke.executeAsync({ organizationId, keyId }), () =>
          toast.success("API key revoked"),
        )
      }
    />
  );
}

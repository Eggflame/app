"use client";

import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";
import { useRefreshTransition } from "@/hooks/use-refresh-transition";

interface BulkResult {
  attempted: number;
  succeeded: number;
  failed: { length: number };
}

// biome-ignore lint/suspicious/noExplicitAny: next-safe-action doesn't export its StandardSchemaV1 type, so the input schema slot can't be named directly.
type LooseSchema = any;

type BulkSettlementActionFn<Data extends BulkResult> = Parameters<
  typeof useAction<string, LooseSchema, LooseSchema, Data>
>[0];

/**
 * Shared toast/refresh handling for the bulk deliverable-approve and
 * payout-release actions, whose `{ attempted, succeeded, failed }` result
 * shape and success/partial-failure copy are otherwise duplicated at every
 * call site.
 */
export function useBulkSettlementAction<Data extends BulkResult>(
  action: BulkSettlementActionFn<Data>,
  {
    verb,
    noun,
    errorMessage,
  }: { verb: string; noun: string; errorMessage: string },
) {
  const { refresh, isRefreshing } = useRefreshTransition();

  const bulkAction = useAction(action, {
    onSuccess: ({ data }) => {
      if (!data) return;
      if (data.failed.length > 0) {
        toast.warning(
          `${verb} ${data.succeeded} of ${data.attempted} · ${data.failed.length} failed`,
        );
      } else {
        toast.success(
          `${verb} ${data.succeeded} ${noun}${data.succeeded === 1 ? "" : "s"}`,
        );
      }
      refresh();
    },
    onError: ({ error }) => toast.error(error.serverError ?? errorMessage),
  });

  return {
    execute: bulkAction.execute,
    isPending: bulkAction.isPending || isRefreshing,
  };
}

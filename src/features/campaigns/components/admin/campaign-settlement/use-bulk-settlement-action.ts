"use client";

import { useAction } from "next-safe-action/hooks";
import { toast } from "sonner";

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
 * Shared success/partial-failure toast copy for the bulk deliverable-approve
 * and payout-release actions, whose `{ attempted, succeeded, failed }` result
 * shape is otherwise duplicated at every call site. Spread into `useAction`
 * or `useOptimisticAction` options.
 */
export function bulkSettlementToasts({
  verb,
  noun,
  errorMessage,
}: {
  verb: string;
  noun: string;
  errorMessage: string;
}) {
  return {
    onSuccess: ({ data }: { data?: BulkResult }) => {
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
    },
    onError: ({ error }: { error: { serverError?: string } }) =>
      toast.error(error.serverError ?? errorMessage),
  };
}

export function useBulkSettlementAction<Data extends BulkResult>(
  action: BulkSettlementActionFn<Data>,
  config: { verb: string; noun: string; errorMessage: string },
) {
  const bulkAction = useAction(action, bulkSettlementToasts(config));

  return {
    execute: bulkAction.execute,
    isPending: bulkAction.isPending,
  };
}

import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  type LoadedTask,
  type ReleaseTask,
  taskHash,
} from "@/scripts/release-tasks";
import payoutLineItemIndex from "./0001-payout-line-item-index";
import payoutTransferIndex from "./0002-payout-transfer-index";
import invoiceRecipientEmailIndex from "./0003-invoice-recipient-email-index";

export const TASKS: Record<string, ReleaseTask> = {
  "0001-payout-line-item-index": payoutLineItemIndex,
  "0002-payout-transfer-index": payoutTransferIndex,
  "0003-invoice-recipient-email-index": invoiceRecipientEmailIndex,
};

export const loadTasks = (): LoadedTask[] =>
  Object.entries(TASKS)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([id, task]) => ({
      id,
      hash: taskHash(readFileSync(join(import.meta.dirname, `${id}.ts`))),
      task,
    }));

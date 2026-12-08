import { describe, expect, it, vi } from "vitest";
import { createDeliverableColumns } from "@/features/campaigns/components/admin/campaign-settlement/deliverables-columns";
import { columns as campaigns } from "@/features/campaigns/components/admin/columns";
import { columns as invoices } from "@/features/invoices/components/admin/columns";
import { columns as payouts } from "@/features/payouts/components/admin/columns";
import type { ColumnDef } from "@/lib/table-features";

vi.mock("@/lib/safe-action");
vi.mock("@/lib/prisma");
vi.mock("@/lib/stripe");
vi.mock("@/lib/logger");

type AnyColumn = ColumnDef<never>;

const columnId = (column: AnyColumn) =>
  column.id ?? ("accessorKey" in column ? String(column.accessorKey) : "");

const deliverables = createDeliverableColumns({
  campaignStatus: "active",
  currency: "EUR",
  selectable: true,
  locked: false,
});

const lists: Record<
  string,
  { columns: AnyColumn[]; key: string[]; statusUnderName?: boolean }
> = {
  campaigns: { columns: campaigns as AnyColumn[], key: ["name", "total"] },
  invoices: {
    columns: invoices as AnyColumn[],
    key: ["campaign", "amountDue"],
  },
  payouts: {
    columns: payouts as AnyColumn[],
    key: ["creator", "creatorAmount"],
    statusUnderName: true,
  },
  deliverables: {
    columns: deliverables as AnyColumn[],
    key: ["creator", "deliverableStatus", "amount"],
  },
};

describe.each(Object.entries(lists))("%s list on a phone", (_name, list) => {
  it("keeps name, status column and amount visible", () => {
    const ids = list.columns.map(columnId);
    const status = list.statusUnderName
      ? undefined
      : ids.find((id) => id.toLowerCase().includes("status"));
    for (const id of [...list.key, ...(status ? [status] : [])]) {
      const column = list.columns.find((c) => columnId(c) === id);
      expect(column, id).toBeDefined();
      expect(column?.meta?.hideOnMobile, id).toBeFalsy();
    }
  });

  it("hides at least one secondary column", () => {
    expect(list.columns.some((column) => column.meta?.hideOnMobile)).toBe(true);
  });

  it("hides the actions column", () => {
    const actions = list.columns.find((c) => columnId(c) === "actions");
    if (actions) expect(actions.meta?.hideOnMobile).toBe(true);
  });
});

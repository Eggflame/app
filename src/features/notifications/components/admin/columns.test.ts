import { describe, expect, it } from "vitest";
import type { AdminNotificationItem } from "@/features/notifications/db";
import { selectCellLabel } from "@/test/helpers";
import { columns } from "./columns";

describe("notification columns", () => {
  it("names each row checkbox after its notification", () => {
    const row = { title: "Invoice INV-7 paid" } as AdminNotificationItem;
    expect(selectCellLabel(columns[0], row)).toBe(
      "Select notification: Invoice INV-7 paid",
    );
  });
});

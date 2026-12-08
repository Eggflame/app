import { toast } from "sonner";
import { describe, expect, it, vi } from "vitest";
import { RetrySelfBilledInvoiceButton } from "./retry-button";

const hook = vi.hoisted(() => ({
  execute: vi.fn(),
  executeAsync: vi.fn(),
  isPending: false,
}));

vi.mock("next-safe-action/hooks", () => ({ useAction: () => hook }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/features/self-billed-invoices/actions", () => ({
  adminRetrySelfBilledInvoiceAction: vi.fn(),
}));

function click() {
  return RetrySelfBilledInvoiceButton({ payoutId: "payout-1" }).props.onClick();
}

describe("RetrySelfBilledInvoiceButton", () => {
  it("confirms success even if the refresh already removed the button", async () => {
    hook.executeAsync.mockResolvedValue({ data: {} });

    await click();

    expect(hook.executeAsync).toHaveBeenCalledWith({ payoutId: "payout-1" });
    expect(toast.success).toHaveBeenCalledWith("Self-billed invoice issued");
  });

  it("leaves a failed action to the hook's onError", async () => {
    vi.mocked(toast.success).mockClear();

    hook.executeAsync.mockResolvedValue({ serverError: "Stripe is down" });
    await click();
    hook.executeAsync.mockRejectedValue(new Error("network"));
    await click();

    expect(toast.success).not.toHaveBeenCalled();
  });
});

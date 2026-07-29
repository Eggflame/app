import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");

vi.mock("@/lib/fx", () => ({ getRatesForBase: vi.fn() }));

import { getCampaignFxRatesAction } from "@/features/campaigns/actions/get-fx-rates";
import { getRatesForBase } from "@/lib/fx";
import { resolve } from "@/test/helpers";

describe("getCampaignFxRatesAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the rate map for the requested base", async () => {
    resolve(getRatesForBase, { USD: 1.08, GBP: 0.85 });

    const result = await getCampaignFxRatesAction({ base: "EUR" });

    expect(getRatesForBase).toHaveBeenCalledWith("EUR");
    expect(result).toEqual({
      data: { base: "EUR", rates: { USD: 1.08, GBP: 0.85 } },
    });
  });

  it("uppercases the base for both the lookup and the response", async () => {
    resolve(getRatesForBase, { EUR: 0.92 });

    const result = await getCampaignFxRatesAction({ base: "usd" });

    expect(getRatesForBase).toHaveBeenCalledWith("USD");
    expect(result).toEqual({ data: { base: "USD", rates: { EUR: 0.92 } } });
  });

  it("passes a null rate map straight through", async () => {
    resolve(getRatesForBase, null);

    const result = await getCampaignFxRatesAction({ base: "EUR" });

    expect(result).toEqual({ data: { base: "EUR", rates: null } });
  });

  it("rejects an empty base before hitting the FX layer", async () => {
    const result = await getCampaignFxRatesAction({ base: "" });

    expect(result).toHaveProperty("validationErrors");
    expect(getRatesForBase).not.toHaveBeenCalled();
  });
});

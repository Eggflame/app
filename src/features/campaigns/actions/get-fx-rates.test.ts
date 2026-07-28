import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action", () => {
  class ActionError extends Error {}
  const ctx = {
    user: { id: "usr_admin", email: "admin@eggflame.com", role: "admin" },
    session: { id: "ses_1", activeOrganizationId: "org_platform" },
    platform: { id: "plat_1", organizationId: "org_platform" },
  };
  type Handler = (args: {
    parsedInput: never;
    ctx: typeof ctx;
  }) => Promise<unknown>;
  const client = {
    inputSchema: (schema: { parse: (input: unknown) => unknown }) => ({
      action: (handler: Handler) => async (input: unknown) => {
        let parsedInput: unknown;
        try {
          parsedInput = schema.parse(input);
        } catch (error) {
          return { validationErrors: error };
        }
        try {
          return {
            data: await handler({ parsedInput: parsedInput as never, ctx }),
          };
        } catch (error) {
          if (error instanceof ActionError) {
            return { serverError: error.message };
          }
          throw error;
        }
      },
    }),
  };
  return {
    ActionError,
    actionClient: client,
    sessionActionClient: client,
    adminActionClient: client,
  };
});

vi.mock("@/lib/fx", () => ({ getRatesForBase: vi.fn() }));

import { getCampaignFxRatesAction } from "@/features/campaigns/actions/get-fx-rates";
import { getRatesForBase } from "@/lib/fx";

describe("getCampaignFxRatesAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the rate map for the requested base", async () => {
    vi.mocked(getRatesForBase).mockResolvedValue({ USD: 1.08, GBP: 0.85 });

    const result = await getCampaignFxRatesAction({ base: "EUR" });

    expect(getRatesForBase).toHaveBeenCalledWith("EUR");
    expect(result).toEqual({
      data: { base: "EUR", rates: { USD: 1.08, GBP: 0.85 } },
    });
  });

  it("uppercases the base for both the lookup and the response", async () => {
    vi.mocked(getRatesForBase).mockResolvedValue({ EUR: 0.92 });

    const result = await getCampaignFxRatesAction({ base: "usd" });

    expect(getRatesForBase).toHaveBeenCalledWith("USD");
    expect(result).toEqual({ data: { base: "USD", rates: { EUR: 0.92 } } });
  });

  it("passes a null rate map straight through", async () => {
    vi.mocked(getRatesForBase).mockResolvedValue(null);

    const result = await getCampaignFxRatesAction({ base: "EUR" });

    expect(result).toEqual({ data: { base: "EUR", rates: null } });
  });

  it("rejects an empty base before hitting the FX layer", async () => {
    const result = await getCampaignFxRatesAction({ base: "" });

    expect(result).toHaveProperty("validationErrors");
    expect(getRatesForBase).not.toHaveBeenCalled();
  });
});

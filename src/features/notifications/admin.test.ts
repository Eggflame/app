import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/platform/db", () => ({
  getPlatform: vi.fn(),
}));

vi.mock("@/features/notifications/emit", () => ({
  emitNotificationToOrganizationOwners: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    warn: vi.fn(),
    info: vi.fn(),
    error: vi.fn(),
  },
}));

import { emitAdminEvent } from "@/features/notifications/admin";
import { emitNotificationToOrganizationOwners } from "@/features/notifications/emit";
import { getPlatform } from "@/features/platform/db";
import { logger } from "@/lib/logger";

describe("emitAdminEvent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("resolves the Platform org and forwards to organization owners", async () => {
    vi.mocked(getPlatform).mockResolvedValue({
      id: "platform_1",
      organizationId: "org_admin",
    } as never);
    vi.mocked(emitNotificationToOrganizationOwners).mockResolvedValue([
      { id: "n_1" } as never,
    ]);

    const payload = {
      type: "transfer_failed" as const,
      title: "Transfer failed",
      body: "Stripe transfer for creator X failed",
      entity: "payout",
      entityId: "payout_1",
    };

    const result = await emitAdminEvent(payload);

    expect(getPlatform).toHaveBeenCalledTimes(1);
    expect(emitNotificationToOrganizationOwners).toHaveBeenCalledWith(
      "org_admin",
      payload,
    );
    expect(result).toEqual([{ id: "n_1" }]);
  });

  it("logs a warning and returns null when no Platform row exists", async () => {
    vi.mocked(getPlatform).mockResolvedValue(null);

    const result = await emitAdminEvent({
      type: "generic",
      title: "Something happened",
    });

    expect(result).toBeNull();
    expect(emitNotificationToOrganizationOwners).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledTimes(1);
  });
});

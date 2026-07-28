import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/notifications/db", () => ({
  createNotification: vi.fn(),
  getOrganizationOwnerUserIds: vi.fn(),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

import {
  createNotification,
  getOrganizationOwnerUserIds,
} from "@/features/notifications/db";
import { logger } from "@/lib/logger";
import { emitNotification, emitNotificationToOrganizationOwners } from "./emit";

const VALID_INPUT = {
  userId: "usr_1",
  type: "invoice_paid" as const,
  title: "Invoice paid",
  body: "Invoice inv_1 was paid",
  entity: "invoice",
  entityId: "inv_1",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(createNotification).mockResolvedValue({ id: "n_1" } as never);
});

describe("emitNotification", () => {
  it("persists a valid notification and returns the row", async () => {
    const result = await emitNotification(VALID_INPUT);

    expect(createNotification).toHaveBeenCalledWith({
      userId: "usr_1",
      type: "invoice_paid",
      title: "Invoice paid",
      body: "Invoice inv_1 was paid",
      entity: "invoice",
      entityId: "inv_1",
    });
    expect(result).toEqual({ id: "n_1" });
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it("coalesces omitted optional fields to null", async () => {
    await emitNotification({
      userId: "usr_1",
      type: "generic",
      title: "Heads up",
    });

    expect(createNotification).toHaveBeenCalledWith({
      userId: "usr_1",
      type: "generic",
      title: "Heads up",
      body: null,
      entity: null,
      entityId: null,
    });
  });

  it("warns and returns null on an unknown notification type without persisting", async () => {
    const result = await emitNotification({
      ...VALID_INPUT,
      type: "not_a_type",
    } as never);

    expect(result).toBeNull();
    expect(createNotification).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ input: expect.anything() }),
      "emitNotification received invalid input; skipping",
    );
  });

  it("warns and returns null on an empty title or userId", async () => {
    expect(await emitNotification({ ...VALID_INPUT, title: "" })).toBeNull();
    expect(await emitNotification({ ...VALID_INPUT, userId: "" })).toBeNull();
    expect(createNotification).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledTimes(2);
  });

  it("swallows persistence failures with a warning and returns null", async () => {
    vi.mocked(createNotification).mockRejectedValue(new Error("db down"));

    const result = await emitNotification(VALID_INPUT);

    expect(result).toBeNull();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ err: expect.any(Error) }),
      "Failed to persist notification",
    );
  });
});

describe("emitNotificationToOrganizationOwners", () => {
  it("fans the payload out to every owner of the organization", async () => {
    vi.mocked(getOrganizationOwnerUserIds).mockResolvedValue([
      "usr_a",
      "usr_b",
    ]);
    vi.mocked(createNotification)
      .mockResolvedValueOnce({ id: "n_a" } as never)
      .mockResolvedValueOnce({ id: "n_b" } as never);

    const result = await emitNotificationToOrganizationOwners("org_admin", {
      type: "transfer_failed",
      title: "Transfer failed",
    });

    expect(getOrganizationOwnerUserIds).toHaveBeenCalledWith("org_admin");
    expect(createNotification).toHaveBeenCalledTimes(2);
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "usr_a", type: "transfer_failed" }),
    );
    expect(createNotification).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "usr_b", type: "transfer_failed" }),
    );
    expect(result).toEqual([{ id: "n_a" }, { id: "n_b" }]);
  });

  it("returns an empty array when the organization has no owners", async () => {
    vi.mocked(getOrganizationOwnerUserIds).mockResolvedValue([]);

    const result = await emitNotificationToOrganizationOwners("org_empty", {
      type: "generic",
      title: "Hello",
    });

    expect(result).toEqual([]);
    expect(createNotification).not.toHaveBeenCalled();
  });

  it("yields null entries for owners whose notification fails validation or persistence", async () => {
    vi.mocked(getOrganizationOwnerUserIds).mockResolvedValue([
      "usr_ok",
      "usr_fail",
    ]);
    vi.mocked(createNotification)
      .mockResolvedValueOnce({ id: "n_ok" } as never)
      .mockRejectedValueOnce(new Error("db down"));

    const result = await emitNotificationToOrganizationOwners("org_admin", {
      type: "generic",
      title: "Hello",
    });

    expect(result).toEqual([{ id: "n_ok" }, null]);
  });
});

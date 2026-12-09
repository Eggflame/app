import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/safe-action");
vi.mock("@/features/deliverables/db", () => ({
  DeliverableAlreadyLinkedError: class extends Error {},
  deleteTrackedLink: vi.fn(),
  getDeliverableTrackedLink: vi.fn(),
  mintTrackedLink: vi.fn(),
  resetTrackedLinkClicks: vi.fn(),
  updateTrackedLinkDestination: vi.fn(),
}));

import {
  adminDeleteTrackedLinkAction,
  adminEditTrackedLinkDestinationAction,
  adminResetTrackedLinkClicksAction,
} from "@/features/deliverables/actions/admin-tracked-link";
import {
  deleteTrackedLink,
  getDeliverableTrackedLink,
  resetTrackedLinkClicks,
  updateTrackedLinkDestination,
} from "@/features/deliverables/db";
import { resolve } from "@/test/helpers";

const RACE_MESSAGE =
  "Short link changed since it was loaded. Refresh and try again.";

beforeEach(() => {
  vi.clearAllMocks();
  resolve(getDeliverableTrackedLink, {
    trackedLink: { slug: "bcdf1234", destinationUrl: "https://brand.test" },
    campaign: { status: "active", archivedAt: null },
  });
});

describe("tracked link actions when the link changes after it was loaded", () => {
  it.each([
    [
      "edit",
      updateTrackedLinkDestination,
      () =>
        adminEditTrackedLinkDestinationAction({
          deliverableId: "del_1",
          destinationUrl: "https://brand.test/next",
        }),
    ],
    [
      "delete",
      deleteTrackedLink,
      () => adminDeleteTrackedLinkAction({ deliverableId: "del_1" }),
    ],
    [
      "reset",
      resetTrackedLinkClicks,
      () => adminResetTrackedLinkClicksAction({ deliverableId: "del_1" }),
    ],
  ] as const)(
    "%s returns the race error when no row changed",
    async (_name, write, run) => {
      resolve(write, 0);

      expect(await run()).toEqual({ serverError: RACE_MESSAGE });
    },
  );
});

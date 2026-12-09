import { expect, it } from "vitest";
import {
  ACTIVATION_CLAIM_TTL_MS,
  isActivationInFlight,
} from "@/features/campaigns/db";

it("expires exactly at the time limit", () => {
  const startedAt = new Date("2027-01-01T00:00:00.000Z");
  const at = (ms: number) => new Date(startedAt.getTime() + ms);

  expect(
    isActivationInFlight(
      { activationStartedAt: startedAt },
      at(ACTIVATION_CLAIM_TTL_MS - 1),
    ),
  ).toBe(true);
  expect(
    isActivationInFlight(
      { activationStartedAt: startedAt },
      at(ACTIVATION_CLAIM_TTL_MS),
    ),
  ).toBe(false);
  expect(isActivationInFlight({ activationStartedAt: null })).toBe(false);
});

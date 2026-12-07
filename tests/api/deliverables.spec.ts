import { expect, test } from "@playwright/test";
import { bearer, seedOrganizationApiKey } from "../helpers/api-keys";
import { adminSession, type SessionCookie } from "../helpers/auth";
import { seedDeliverables } from "../helpers/seed";

let adminCookies: SessionCookie[];

test.beforeAll(async () => {
  adminCookies = await adminSession();
});

const _forbiddenKeys = /"(amount|clickCount|excluded|internalNotes)"/;

test.describe("GET /api/v0/deliverables/{id}", () => {
  test("returns 404 for a deliverable on a draft campaign or of another brand", async ({
    request,
  }) => {
    const draft = await seedDeliverables("draft");
    const other = await seedDeliverables("active");
    const key = await seedOrganizationApiKey(
      adminCookies,
      draft.brand.organizationId,
    );

    for (const id of [
      draft.trackedDeliverableId,
      other.trackedDeliverableId,
      "000000000000000000000000",
      "not-an-id",
    ]) {
      const response = await request.get(`/api/v0/deliverables/${id}`, {
        headers: bearer(key),
      });

      expect(response.status()).toBe(404);
      expect(await response.json()).toEqual({
        ok: false,
        message: "Not found",
      });
    }
  });
});

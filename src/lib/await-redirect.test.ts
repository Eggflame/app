import { redirect } from "next/navigation";
import { describe, expect, it } from "vitest";
import { awaitRedirect } from "./await-redirect";

function redirectError() {
  try {
    redirect("/admin/campaigns/cmp_1");
  } catch (error) {
    return error;
  }
}

describe("awaitRedirect", () => {
  it("reports a redirect when the action throws a navigation error", async () => {
    const outcome = await awaitRedirect(Promise.reject(redirectError()));

    expect(outcome).toEqual({ redirected: true });
  });

  it("returns the result when the action resolves", async () => {
    const outcome = await awaitRedirect(
      Promise.resolve({ serverError: "Campaign not found" }),
    );

    expect(outcome).toEqual({
      redirected: false,
      result: { serverError: "Campaign not found" },
    });
  });

  it("rethrows errors that are not navigations", async () => {
    const error = new Error("network down");

    await expect(awaitRedirect(Promise.reject(error))).rejects.toBe(error);
  });
});
